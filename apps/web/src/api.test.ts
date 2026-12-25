import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createDemoProvider } from "@platform/llm";
import { createWebServer } from "./server.js";
import type { WebServer } from "./server.js";

const TOKEN = "test-token";

let app: WebServer;
let base: string;
let workspace: string;
let dataDir: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "api-workspace-"));
  dataDir = await mkdtemp(path.join(os.tmpdir(), "api-data-"));
  app = createWebServer({
    token: TOKEN,
    workspace,
    dataDir,
    createProvider: () => createDemoProvider(),
  });
  base = `http://127.0.0.1:${await app.start(0)}`;
});

afterEach(async () => {
  await app.close();
  await rm(workspace, { recursive: true, force: true });
  await rm(dataDir, { recursive: true, force: true });
});

function get(pathname: string): Promise<Response> {
  return fetch(`${base}${pathname}`, { headers: { "x-agent-token": TOKEN } });
}

function post(pathname: string, body: unknown): Promise<Response> {
  return fetch(`${base}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-agent-token": TOKEN },
    body: JSON.stringify(body),
  });
}

test("the tree lists folders first and hides git and node_modules", async () => {
  await mkdir(path.join(workspace, "src"));
  await mkdir(path.join(workspace, ".git"));
  await mkdir(path.join(workspace, "node_modules"));
  await writeFile(path.join(workspace, "README.md"), "hi", "utf8");

  const response = await get("/api/tree");
  const { entries } = (await response.json()) as { entries: Array<{ name: string; type: string }> };

  assert.equal(response.status, 200);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["src", "README.md"],
  );
});

test("the tree and file routes refuse paths outside the workspace", async () => {
  assert.equal((await get("/api/tree?path=..")).status, 400);
  assert.equal((await get("/api/file?path=../secret.txt")).status, 400);
});

test("a file can be opened, and missing or binary files get clear errors", async () => {
  await writeFile(path.join(workspace, "a.txt"), "hello", "utf8");
  await writeFile(path.join(workspace, "image.bin"), Buffer.from([0, 1, 2]));

  const opened = await get("/api/file?path=a.txt");
  assert.equal(opened.status, 200);
  assert.equal(((await opened.json()) as { content: string }).content, "hello");

  assert.equal((await get("/api/file?path=missing.txt")).status, 404);
  assert.equal((await get("/api/file?path=image.bin")).status, 415);
});

test("a file can be saved", async () => {
  const response = await post("/api/save", { path: "notes.txt", content: "saved from the editor" });

  assert.equal(response.status, 200);
  assert.equal(await readFile(path.join(workspace, "notes.txt"), "utf8"), "saved from the editor");
  assert.equal((await post("/api/save", { path: "../x.txt", content: "no" })).status, 400);
});

test("saving is refused while the agent is running", async () => {
  const started = await post("/api/run", { task: "demo" });
  assert.equal(started.status, 202);

  const response = await post("/api/save", { path: "notes.txt", content: "too early" });

  assert.equal(response.status, 409);
});

test("the editor files are served only with the right token", async () => {
  const good = await fetch(`${base}/s/${TOKEN}/monaco/vs/loader.js`);
  assert.equal(good.status, 200);
  assert.match(good.headers.get("content-type") ?? "", /javascript/);
  assert.ok((await good.text()).length > 1000);

  assert.equal((await fetch(`${base}/s/wrong/monaco/vs/loader.js`)).status, 401);
});

test("the editor route refuses traversal", async () => {
  for (const requested of ["%2e%2e/%2e%2e/package.json", "vs%5C..%5C..%5Cpackage.json", "vs/missing.js"]) {
    const status = (await fetch(`${base}/s/${TOKEN}/monaco/${requested}`)).status;
    assert.ok(status === 404 || status === 401, `${requested} returned ${status}`);
  }
});

test("conditional saves reject stale content and creating over an existing file", async () => {
  const file = path.join(workspace, "a.txt");
  await writeFile(file, "existing");
  for (const expected of [null, "old"]) {
    assert.equal((await post("/api/save", { path: "a.txt", content: "lost", expected })).status, 409);
  }
  assert.equal(await readFile(file, "utf8"), "existing");
  assert.equal(
    (await post("/api/save", { path: "a.txt", content: "new", expected: "existing" })).status,
    200,
  );
  assert.equal(await readFile(file, "utf8"), "new");
});

test("racing start requests can only claim one active run", async () => {
  const calls = await Promise.all([post("/api/run", { task: "demo" }), post("/api/run", { task: "demo2" })]);
  assert.deepEqual(calls.map((r) => r.status).sort(), [202, 409]);
  assert.equal((await post("/api/cancel?sessionId=other", {})).status, 409);
  assert.equal((await post("/api/cancel", {})).status, 200);
  const events = await (await get("/api/events")).text();
  assert.match(events, /Cancelled/);
});
