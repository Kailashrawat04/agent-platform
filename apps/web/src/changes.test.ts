import assert from "node:assert/strict";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createDemoProvider } from "@platform/llm";
import type { Event } from "@platform/protocol";
import { CheckpointJournal } from "@platform/storage";
import { listChangedFiles, readOriginalText } from "./changes.js";
import { FileError } from "./files.js";
import { createWebServer } from "./server.js";
import type { WebServer } from "./server.js";

const TOKEN = "changes-token";

let app: WebServer;
let base: string;
let workspace: string;
let dataDir: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "changes-ws-"));
  dataDir = await mkdtemp(path.join(os.tmpdir(), "changes-data-"));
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

/** Start a demo run, approve every request, and wait until the run has ended. */
async function runAndApprove(): Promise<void> {
  const started = await post("/api/run", { task: "demo" });
  assert.equal(started.status, 202);

  const stream = await fetch(`${base}/api/events?token=${TOKEN}`);
  assert.ok(stream.body);
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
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
        if (event.type === "approval.requested") {
          await post("/api/approve", { requestId: event.requestId, allow: true });
        }
      }
      end = buffer.indexOf("\n\n");
    }
  }
}

test("listChangedFiles reports created and modified files and drops restored or vanished ones", async () => {
  const journal = new CheckpointJournal(dataDir);
  const edited = path.join(workspace, "edited.txt");
  const restored = path.join(workspace, "restored.txt");
  const created = path.join(workspace, "created.txt");
  const vanished = path.join(workspace, "vanished.txt");
  await writeFile(edited, "before", "utf8");
  await writeFile(restored, "same", "utf8");

  await journal.recordFile("s1", edited);
  await writeFile(edited, "after", "utf8");
  await journal.recordFile("s1", restored);
  await writeFile(restored, "different", "utf8");
  await writeFile(restored, "same", "utf8");
  await journal.recordFile("s1", created);
  await writeFile(created, "new", "utf8");
  await journal.recordFile("s1", vanished);

  assert.deepEqual(await listChangedFiles(journal, "s1", workspace), [
    { path: "edited.txt", status: "modified" },
    { path: "created.txt", status: "created" },
  ]);
});

test("readOriginalText returns the earlier text and explains when there is none", async () => {
  const journal = new CheckpointJournal(dataDir);
  const edited = path.join(workspace, "edited.txt");
  const binary = path.join(workspace, "image.bin");
  const created = path.join(workspace, "created.txt");
  await writeFile(edited, "before", "utf8");
  await writeFile(binary, Buffer.from([1, 0, 2]));

  await journal.recordFile("s1", edited);
  await writeFile(edited, "after", "utf8");
  await journal.recordFile("s1", binary);
  await writeFile(binary, "text now", "utf8");
  await journal.recordFile("s1", created);
  await writeFile(created, "new", "utf8");

  assert.deepEqual(await readOriginalText(journal, "s1", workspace, "edited.txt"), { content: "before" });
  await assert.rejects(readOriginalText(journal, "s1", workspace, "created.txt"), (error) => {
    return error instanceof FileError && error.status === 404;
  });
  await assert.rejects(readOriginalText(journal, "s1", workspace, "image.bin"), (error) => {
    return error instanceof FileError && error.status === 415;
  });
  await assert.rejects(readOriginalText(journal, "s1", workspace, "untouched.txt"), (error) => {
    return error instanceof FileError && error.status === 404;
  });
});

test("there are no changes before any run", async () => {
  const response = await get("/api/changes");

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { files: [] });
  assert.equal((await get("/api/original?path=a.txt")).status, 404);
});

test("changes from a run can be listed and reverted one file at a time", { timeout: 15_000 }, async () => {
  await runAndApprove();

  const listed = (await (await get("/api/changes")).json()) as {
    files: Array<{ path: string; status: string }>;
  };
  assert.equal(listed.files.length, 1);
  const change = listed.files[0];
  assert.ok(change);
  assert.equal(change.status, "created");
  assert.match(change.path, /\.txt$/);

  const original = await get(`/api/original?path=${encodeURIComponent(change.path)}`);
  assert.equal(original.status, 404);

  const reverted = await post("/api/revert", { path: change.path });
  assert.equal(reverted.status, 200);
  await assert.rejects(access(path.join(workspace, change.path)));
  assert.deepEqual(await (await get("/api/changes")).json(), { files: [] });
});

test("reverting is refused while the agent is running and for untouched files", { timeout: 15_000 }, async () => {
  const started = await post("/api/run", { task: "demo" });
  assert.equal(started.status, 202);
  assert.equal((await post("/api/revert", { path: "a.txt" })).status, 409);

  await post("/api/cancel", {});
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal((await post("/api/revert", { path: "../outside.txt" })).status, 400);
});
