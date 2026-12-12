import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { runTool } from "./index.js";

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "tools-test-"));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

test("write_file creates a file and read_file returns it", async () => {
  const ctx = { workspace };
  const created = await runTool("write_file", { path: "src/hello.txt", content: "hello\nworld\n" }, ctx);
  assert.equal(created.isError, false);
  const read = await runTool("read_file", { path: "src/hello.txt" }, ctx);
  assert.equal(read.output, "hello\nworld\n");
});

test("write_file refuses to overwrite an existing file", async () => {
  const ctx = { workspace };
  await runTool("write_file", { path: "a.txt", content: "one" }, ctx);
  const again = await runTool("write_file", { path: "a.txt", content: "two" }, ctx);
  assert.equal(again.isError, true);
  assert.match(again.output, /already exists/);
});

test("edit_file replaces a single exact match", async () => {
  const ctx = { workspace };
  await runTool("write_file", { path: "f.txt", content: "const a = 1;\nconst b = 2;\n" }, ctx);
  const edited = await runTool(
    "edit_file",
    { path: "f.txt", oldString: "const b = 2;", newString: "const b = 3;" },
    ctx,
  );
  assert.equal(edited.isError, false);
  assert.equal(await readFile(path.join(workspace, "f.txt"), "utf8"), "const a = 1;\nconst b = 3;\n");
});

test("edit_file rejects an ambiguous match", async () => {
  const ctx = { workspace };
  await runTool("write_file", { path: "f.txt", content: "x\nx\n" }, ctx);
  const result = await runTool("edit_file", { path: "f.txt", oldString: "x", newString: "y" }, ctx);
  assert.equal(result.isError, true);
  assert.match(result.output, /more than once/);
});

test("edit_file works on CRLF files and keeps CRLF", async () => {
  const ctx = { workspace };
  await writeFile(path.join(workspace, "crlf.txt"), "a\r\nb\r\n", "utf8");
  const result = await runTool("edit_file", { path: "crlf.txt", oldString: "a\nb", newString: "x\ny" }, ctx);
  assert.equal(result.isError, false);
  assert.equal(await readFile(path.join(workspace, "crlf.txt"), "utf8"), "x\r\ny\r\n");
});

test("paths outside the workspace are blocked", async () => {
  const ctx = { workspace };
  const relative = await runTool("read_file", { path: "../secret.txt" }, ctx);
  assert.equal(relative.isError, true);
  assert.match(relative.output, /outside the workspace/);

  const absolute = await runTool("read_file", { path: path.join(os.tmpdir(), "secret.txt") }, ctx);
  assert.equal(absolute.isError, true);
  assert.match(absolute.output, /outside the workspace/);
});

test("list_files shows folders with a trailing slash", async () => {
  const ctx = { workspace };
  await runTool("write_file", { path: "src/a.ts", content: "" }, ctx);
  await runTool("write_file", { path: "b.txt", content: "" }, ctx);
  const listed = await runTool("list_files", {}, ctx);
  assert.equal(listed.output, "b.txt\nsrc/");
});

test("unknown tools and invalid input return errors instead of throwing", async () => {
  const ctx = { workspace };
  const unknown = await runTool("nope", {}, ctx);
  assert.equal(unknown.isError, true);
  const invalid = await runTool("read_file", { path: 123 }, ctx);
  assert.equal(invalid.isError, true);
  assert.match(invalid.output, /Invalid input/);
});
