import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { FileError, listDirectory, readTextFile, saveTextFile } from "./files.js";

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "files-test-"));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

async function failure(promise: Promise<unknown>): Promise<FileError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof FileError, "expected a FileError");
    return error;
  }
  throw new assert.AssertionError({ message: "expected the call to fail" });
}

test("listDirectory puts folders first and hides .git and node_modules", async () => {
  await mkdir(path.join(workspace, "src"));
  await mkdir(path.join(workspace, ".git"));
  await mkdir(path.join(workspace, "node_modules"));
  await writeFile(path.join(workspace, "b.txt"), "", "utf8");
  await writeFile(path.join(workspace, "a.txt"), "", "utf8");

  const entries = await listDirectory(workspace, "");

  assert.deepEqual(
    entries.map((entry) => `${entry.type}:${entry.name}`),
    ["dir:src", "file:a.txt", "file:b.txt"],
  );
});

test("listDirectory returns paths relative to the workspace", async () => {
  await mkdir(path.join(workspace, "src"));
  await writeFile(path.join(workspace, "src", "app.ts"), "", "utf8");

  const entries = await listDirectory(workspace, "src");

  assert.deepEqual(entries, [{ name: "app.ts", path: "src/app.ts", type: "file" }]);
});

test("listDirectory refuses paths outside the workspace and reports missing folders", async () => {
  assert.equal((await failure(listDirectory(workspace, ".."))).status, 400);
  assert.equal((await failure(listDirectory(workspace, "nope"))).status, 404);
});

test("readTextFile returns the content of a text file", async () => {
  await writeFile(path.join(workspace, "a.txt"), "hello\r\nworld", "utf8");

  const file = await readTextFile(workspace, "a.txt");

  assert.equal(file.content, "hello\r\nworld");
});

test("readTextFile refuses missing, binary, oversized, outside and .git files", async () => {
  await writeFile(path.join(workspace, "image.bin"), Buffer.from([1, 2, 0, 3]));
  await writeFile(path.join(workspace, "big.txt"), "x".repeat(1_000_001), "utf8");
  await mkdir(path.join(workspace, ".git"));
  await writeFile(path.join(workspace, ".git", "config"), "secret", "utf8");

  assert.equal((await failure(readTextFile(workspace, "missing.txt"))).status, 404);
  assert.equal((await failure(readTextFile(workspace, "image.bin"))).status, 415);
  assert.equal((await failure(readTextFile(workspace, "big.txt"))).status, 413);
  assert.equal((await failure(readTextFile(workspace, "../outside.txt"))).status, 400);
  assert.equal((await failure(readTextFile(workspace, ".git/config"))).status, 403);
  assert.equal((await failure(readTextFile(workspace, ""))).status, 400);
});

test("saveTextFile writes a new file and replaces an existing one", async () => {
  await saveTextFile(workspace, "new.txt", "first");
  await saveTextFile(workspace, "new.txt", "second");

  assert.equal(await readFile(path.join(workspace, "new.txt"), "utf8"), "second");
});

test("saveTextFile refuses folders, missing folders, outside paths and .git", async () => {
  await mkdir(path.join(workspace, "src"));
  await mkdir(path.join(workspace, ".git"));

  assert.equal((await failure(saveTextFile(workspace, "src", "x"))).status, 400);
  assert.equal((await failure(saveTextFile(workspace, "nope/a.txt", "x"))).status, 400);
  assert.equal((await failure(saveTextFile(workspace, "../outside.txt", "x"))).status, 400);
  assert.equal((await failure(saveTextFile(workspace, ".git/hooks", "x"))).status, 403);
  assert.equal((await failure(saveTextFile(workspace, "big.txt", "x".repeat(1_000_001)))).status, 413);
});
