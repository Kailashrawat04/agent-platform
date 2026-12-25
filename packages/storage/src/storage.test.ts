import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { runAgent } from "@platform/agent-core";
import { FakeProvider, textResponse, toolUseResponse } from "@platform/llm";
import type { Event } from "@platform/protocol";
import { CheckpointJournal, prepareLocations, SessionStore } from "./index.js";

let dataDir: string;
let workspace: string;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "storage-data-"));
  workspace = await mkdtemp(path.join(os.tmpdir(), "storage-workspace-"));
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
  await rm(workspace, { recursive: true, force: true });
});

function started(sessionId: string, timestamp: number): Event {
  return { type: "session.started", sessionId, timestamp };
}

function completed(sessionId: string, timestamp: number): Event {
  return { type: "session.completed", sessionId, timestamp };
}

function failed(sessionId: string, timestamp: number): Event {
  return { type: "session.failed", sessionId, timestamp, error: "boom" };
}

test("SessionStore saves events and reads them back in order", async () => {
  const store = new SessionStore(dataDir);
  const events: Event[] = [
    started("s1", 1),
    { type: "agent.message", sessionId: "s1", timestamp: 2, text: "hi" },
    completed("s1", 3),
  ];

  for (const event of events) await store.append(event);

  assert.deepEqual(await store.readEvents("s1"), events);
});

test("SessionStore keeps order when appends are not awaited", async () => {
  const store = new SessionStore(dataDir);

  for (let i = 1; i <= 20; i++) {
    void store.append({ type: "agent.message", sessionId: "s1", timestamp: i, text: `m${i}` });
  }
  await store.flush();

  const timestamps = (await store.readEvents("s1")).map((event) => event.timestamp);
  assert.deepEqual(
    timestamps,
    Array.from({ length: 20 }, (_, index) => index + 1),
  );
});

test("SessionStore rejects session ids that could escape its folder", async () => {
  const store = new SessionStore(dataDir);

  await assert.rejects(store.append(started("../evil", 1)), /Invalid session id/);
  await assert.rejects(store.readEvents("..\\evil"), /Invalid session id/);
});

test("listSessions reports status and sorts newest first", async () => {
  const store = new SessionStore(dataDir);
  await store.append(started("s1", 10));
  await store.append(completed("s1", 11));
  await store.append(started("s2", 20));
  await store.append(failed("s2", 21));
  await store.append(started("s3", 30));

  const summaries = await store.listSessions();

  assert.deepEqual(
    summaries.map((summary) => [summary.sessionId, summary.status]),
    [
      ["s3", "running"],
      ["s2", "failed"],
      ["s1", "completed"],
    ],
  );
});

test("undo deletes a file that was created during the session", async () => {
  const journal = new CheckpointJournal(dataDir);
  const file = path.join(workspace, "new.txt");

  await journal.recordFile("s1", file);
  await writeFile(file, "created", "utf8");
  const restored = await journal.undoSession("s1", workspace);

  await assert.rejects(access(file));
  assert.equal(restored.length, 1);
});

test("undo restores the original content after several edits", async () => {
  const journal = new CheckpointJournal(dataDir);
  const file = path.join(workspace, "a.txt");
  await writeFile(file, "original", "utf8");

  await journal.recordFile("s1", file);
  await writeFile(file, "first edit", "utf8");
  await journal.recordFile("s1", file);
  await writeFile(file, "second edit", "utf8");
  await journal.undoSession("s1", workspace);

  assert.equal(await readFile(file, "utf8"), "original");
});

test("undoing the same session twice does nothing the second time", async () => {
  const journal = new CheckpointJournal(dataDir);
  const file = path.join(workspace, "a.txt");
  await writeFile(file, "original", "utf8");
  await journal.recordFile("s1", file);
  await writeFile(file, "changed", "utf8");

  assert.equal((await journal.undoSession("s1", workspace)).length, 1);
  assert.deepEqual(await journal.undoSession("s1", workspace), []);
});

test("undo refuses to touch files outside the workspace", async () => {
  const journal = new CheckpointJournal(dataDir);
  const file = path.join(workspace, "a.txt");
  await writeFile(file, "original", "utf8");
  await journal.recordFile("s1", file);

  const otherWorkspace = await mkdtemp(path.join(os.tmpdir(), "storage-other-"));
  try {
    await assert.rejects(journal.undoSession("s1", otherWorkspace), /outside the workspace/);
  } finally {
    await rm(otherWorkspace, { recursive: true, force: true });
  }
});

test("an agent session can be undone end to end", async () => {
  const journal = new CheckpointJournal(dataDir);
  const existing = path.join(workspace, "a.txt");
  const created = path.join(workspace, "b.txt");
  await writeFile(existing, "one", "utf8");

  const provider = new FakeProvider([
    toolUseResponse("t1", "edit_file", { path: "a.txt", oldString: "one", newString: "two" }),
    toolUseResponse("t2", "write_file", { path: "b.txt", content: "new" }),
    textResponse("done"),
  ]);

  await runAgent("change some files", {
    provider,
    workspace,
    sessionId: "s1",
    requestApproval: async () => true,
    onBeforeWrite: (file) => journal.recordFile("s1", file),
  });

  assert.equal(await readFile(existing, "utf8"), "two");
  assert.equal(await readFile(created, "utf8"), "new");

  await journal.undoSession("s1", workspace);

  assert.equal(await readFile(existing, "utf8"), "one");
  await assert.rejects(access(created));
});

test("follow-ups only include completed turns in the same workspace and provider", async () => {
  const store = new SessionStore(dataDir);
  for (const id of ["one", "two"]) {
    await store.append({
      type: "session.started",
      sessionId: id,
      workspace,
      provider: "compatible",
      task: "question " + id,
      parentId: id === "one" ? undefined : "one",
      timestamp: 1,
    });
    await store.append({ type: "agent.message", text: "intermediate", sessionId: id, timestamp: 2 });
    await store.append({ type: "agent.message", text: "answer " + id, sessionId: id, timestamp: 3 });
    await store.append(completed(id, 4));
  }
  assert.deepEqual(await store.history("two", workspace, "compatible"), [
    { task: "question one", reply: "answer one" },
    { task: "question two", reply: "answer two" },
  ]);
  assert.deepEqual(await store.listSessions("another"), []);
  await assert.rejects(store.history("two", "another", "compatible"), /workspace/);
  await assert.rejects(store.history("two", workspace, "anthropic"), /original provider/);
});

test("undo checks all latest versions before restoring any file", async () => {
  const journal = new CheckpointJournal(dataDir);
  const one = path.join(workspace, "one");
  const two = path.join(workspace, "two");
  await journal.recordFile("demo", one, "agent");
  await writeFile(one, "agent");
  await journal.recordFile("demo", two, "agent");
  await writeFile(two, "later user edit");
  await assert.rejects(journal.undoSession("demo", workspace), /changed after/);
  await assert.rejects(journal.revertFile("demo", workspace, "two"), /changed after/);
  assert.equal(await readFile(one, "utf8"), "agent");
  assert.equal(await readFile(two, "utf8"), "later user edit");
});

test("session storage cannot be placed in a model-readable subfolder", async () => {
  await assert.rejects(prepareLocations(workspace, path.join(workspace, "logs")), /data-dir/);
  const safe = await prepareLocations(workspace, path.join(workspace, ".agent-data"));
  assert.equal(path.basename(safe.dataDir), ".agent-data");
});
