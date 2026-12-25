import assert from "node:assert/strict";
import http from "node:http";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createDemoProvider } from "@platform/llm";
import type { Event } from "@platform/protocol";
import { createWebServer } from "./server.js";
import type { WebServer } from "./server.js";

const TOKEN = "test-token";

let app: WebServer;
let base: string;
let port: number;
let workspace: string;
let dataDir: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "web-workspace-"));
  dataDir = await mkdtemp(path.join(os.tmpdir(), "web-data-"));
  app = createWebServer({
    token: TOKEN,
    workspace,
    dataDir,
    createProvider: () => createDemoProvider("web-demo.txt"),
  });
  port = await app.start(0);
  base = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
  await app.close();
  await rm(workspace, { recursive: true, force: true });
  await rm(dataDir, { recursive: true, force: true });
});

function rawRequest(options: {
  method?: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: "127.0.0.1",
        port,
        method: options.method ?? "GET",
        path: options.path,
        headers: options.headers,
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    request.on("error", reject);
    request.end(options.body);
  });
}

function post(pathname: string, body: unknown): Promise<Response> {
  return fetch(`${base}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-agent-token": TOKEN },
    body: JSON.stringify(body),
  });
}

/** Start a demo run, answer its approval prompt, and collect every event until the stream ends. */
async function runDemo(allow: boolean): Promise<{ sessionId: string; events: Event[] }> {
  const started = await post("/api/run", { task: "demo" });
  assert.equal(started.status, 202);
  const { sessionId } = (await started.json()) as { sessionId: string };

  const stream = await fetch(`${base}/api/events?token=${TOKEN}`);
  assert.equal(stream.status, 200);
  assert.ok(stream.body);

  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  const events: Event[] = [];
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let end = buffer.indexOf("\n\n");
    while (end !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const line = block.split("\n").find((candidate) => candidate.startsWith("data: "));
      if (line) {
        const event = JSON.parse(line.slice("data: ".length)) as Event;
        events.push(event);
        if (event.type === "approval.requested") {
          await post("/api/approve", { requestId: event.requestId, allow });
        }
      }
      end = buffer.indexOf("\n\n");
    }
  }

  return { sessionId, events };
}

test("requests without the token are rejected", async () => {
  const response = await rawRequest({ path: "/api/state" });
  assert.equal(response.status, 401);
});

test("requests addressed to another host are rejected", async () => {
  const response = await rawRequest({
    path: "/api/state",
    headers: { Host: "evil.example", "x-agent-token": TOKEN },
  });
  assert.equal(response.status, 403);
});

test("cross-site POST requests are rejected", async () => {
  const response = await rawRequest({
    method: "POST",
    path: "/api/run",
    headers: {
      "x-agent-token": TOKEN,
      Origin: "http://evil.example",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ task: "demo" }),
  });
  assert.equal(response.status, 403);
});

test("the page is served when the token is right", async () => {
  const response = await rawRequest({ path: `/?token=${TOKEN}` });
  assert.equal(response.status, 200);
  assert.match(response.body, /Agent platform/);
});

test("an approved run creates the file and can be undone", { timeout: 15_000 }, async () => {
  const { sessionId, events } = await runDemo(true);

  assert.equal(events.at(-1)?.type, "session.completed");
  assert.equal(await readFile(path.join(workspace, "web-demo.txt"), "utf8"), "Hello from the demo agent!\n");

  const undone = await post("/api/undo", { sessionId });
  assert.equal(undone.status, 200);
  const { restored } = (await undone.json()) as { restored: string[] };
  assert.equal(restored.length, 1);
  await assert.rejects(access(path.join(workspace, "web-demo.txt")));
});

test("a denied run writes nothing", { timeout: 15_000 }, async () => {
  const { events } = await runDemo(false);

  assert.equal(events.at(-1)?.type, "session.completed");
  await assert.rejects(access(path.join(workspace, "web-demo.txt")));
  assert.ok(
    events.some((event) => event.type === "tool.completed" && event.isError && /denied/.test(event.output)),
  );
});

test("bad run requests get a 400", async () => {
  const unknownProvider = await post("/api/run", { task: "x", provider: "nope" });
  assert.equal(unknownProvider.status, 400);

  const emptyTask = await post("/api/run", { task: "   " });
  assert.equal(emptyTask.status, 400);
});

test("undo rejects session ids that could escape the data folder", async () => {
  const response = await post("/api/undo", { sessionId: "../x" });
  assert.equal(response.status, 400);
});

test(
  "restart restores history, supports follow-up and can undo a saved run",
  { timeout: 15000 },
  async () => {
    const { sessionId } = await runDemo(true);
    await app.close();
    const { FakeProvider, textResponse } = await import("@platform/llm");
    const model = new FakeProvider([textResponse("continued")]);
    app = createWebServer({ token: TOKEN, workspace, dataDir, createProvider: () => model });
    base = "http://127.0.0.1:" + (await app.start(0));
    const read = (route: string) => fetch(base + route, { headers: { "x-agent-token": TOKEN } });
    const history = await read("/api/sessions");
    assert.match(await history.text(), new RegExp(sessionId));
    assert.equal((await read("/api/session?sessionId=unknown")).status, 404);
    assert.match(await (await read("/api/changes?sessionId=" + sessionId)).text(), /web-demo.txt/);
    const response = await post("/api/run", { task: "continue", parentId: sessionId });
    assert.equal(response.status, 202);
    assert.match(await (await read("/api/events")).text(), /continued/);
    assert.equal(model.requests[0]?.messages.length, 3);
    assert.match(JSON.stringify(model.requests[0]?.messages[1]), /web-demo.txt/);
    assert.equal((await post("/api/undo", { sessionId })).status, 200);
    await assert.rejects(access(path.join(workspace, "web-demo.txt")));
  },
);
