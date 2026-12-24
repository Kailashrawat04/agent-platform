import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { CheckpointJournal } from "./index.js";

let dataDir: string;
let workspace: string;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "changes-data-"));
  workspace = await mkdtemp(path.join(os.tmpdir(), "changes-workspace-"));
});

afterEach(async () => {
  await rm(dataDir, { recursive: true, force: true });
  await rm(workspace, { recursive: true, force: true });
});

test("listChanges reports each touched file once, with whether it existed before", async () => {
  const journal = new CheckpointJournal(dataDir);
  const existing = path.join(workspace, "a.txt");
  await writeFile(existing, "one", "utf8");

  await journal.recordFile("s1", existing);
  await writeFile(existing, "two", "utf8");
  await journal.recordFile("s1", existing);
  await writeFile(existing, "three", "utf8");
  await journal.recordFile("s1", path.join(workspace, "b.txt"));
  await journal.recordFile("s1", path.join(workspace, "src", "c.txt"));

  assert.deepEqual(await journal.listChanges("s1", workspace), [
    { path: "a.txt", existed: true },
    { path: "b.txt", existed: false },
    { path: "src/c.txt", existed: false },
  ]);
});

test("readOriginal returns the content from before the first change", async () => {
  const journal = new CheckpointJournal(dataDir);
  const existing = path.join(workspace, "a.txt");
  await writeFile(existing, "one", "utf8");

  await journal.recordFile("s1", existing);
  await writeFile(existing, "two", "utf8");
  await journal.recordFile("s1", existing);
  await writeFile(existing, "three", "utf8");
  await journal.recordFile("s1", path.join(workspace, "new.txt"));

  assert.equal((await journal.readOriginal("s1", workspace, "a.txt"))?.toString("utf8"), "one");
  assert.equal(await journal.readOriginal("s1", workspace, "new.txt"), undefined);
  await assert.rejects(journal.readOriginal("s1", workspace, "other.txt"), /not changed/);
});

test("revertFile restores a changed file and removes a created one", async () => {
  const journal = new CheckpointJournal(dataDir);
  const existing = path.join(workspace, "a.txt");
  const created = path.join(workspace, "new.txt");
  await writeFile(existing, "one", "utf8");

  await journal.recordFile("s1", existing);
  await writeFile(existing, "two", "utf8");
  await journal.recordFile("s1", created);
  await writeFile(created, "made by the agent", "utf8");

  await journal.revertFile("s1", workspace, "a.txt");
  await journal.revertFile("s1", workspace, "new.txt");

  assert.equal(await readFile(existing, "utf8"), "one");
  await assert.rejects(access(created));
});

test("revertFile can bring back a file that was deleted afterwards", async () => {
  const journal = new CheckpointJournal(dataDir);
  const existing = path.join(workspace, "sub", "a.txt");
  await mkdir(path.dirname(existing));
  await writeFile(existing, "one", "utf8");

  await journal.recordFile("s1", existing);
  await writeFile(existing, "two", "utf8");
  await rm(path.dirname(existing), { recursive: true });
  await journal.revertFile("s1", workspace, "sub/a.txt");

  assert.equal(await readFile(existing, "utf8"), "one");
});

test("revertFile and readOriginal refuse paths outside the workspace", async () => {
  const journal = new CheckpointJournal(dataDir);
  await journal.recordFile("s1", path.join(workspace, "a.txt"));

  await assert.rejects(journal.readOriginal("s1", workspace, "../x.txt"), /outside the workspace/);
  await assert.rejects(journal.revertFile("s1", workspace, "../x.txt"), /outside the workspace/);
});

test("changes recorded for another workspace are not listed", async () => {
  const journal = new CheckpointJournal(dataDir);
  await journal.recordFile("s1", path.join(workspace, "a.txt"));

  const other = await mkdtemp(path.join(os.tmpdir(), "changes-other-"));
  try {
    assert.deepEqual(await journal.listChanges("s1", other), []);
  } finally {
    await rm(other, { recursive: true, force: true });
  }
});

test("after undoSession there is nothing left to list", async () => {
  const journal = new CheckpointJournal(dataDir);
  const file = path.join(workspace, "a.txt");
  await journal.recordFile("s1", file);
  await writeFile(file, "x", "utf8");

  await journal.undoSession("s1", workspace);

  assert.deepEqual(await journal.listChanges("s1", workspace), []);
});
