import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { runTool } from "./index.js";
import { truncateMiddle } from "./text.js";
import { symlink } from "node:fs/promises";
import { containerArgs } from "./command-tool.js";

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "more-tools-test-"));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

test("search_code returns matching lines with file and line number", async () => {
  const ctx = { workspace };
  await mkdir(path.join(workspace, "src"));
  await writeFile(path.join(workspace, "src", "a.ts"), "const alpha = 1;\nconst beta = 2;\n", "utf8");
  await writeFile(path.join(workspace, "b.txt"), "beta again\n", "utf8");

  const result = await runTool("search_code", { pattern: "beta" }, ctx);

  assert.equal(result.isError, false);
  assert.equal(result.output, "b.txt:1: beta again\nsrc/a.ts:2: const beta = 2;");
});

test("search_code skips node_modules and binary files", async () => {
  const ctx = { workspace };
  await mkdir(path.join(workspace, "node_modules"));
  await writeFile(path.join(workspace, "node_modules", "x.js"), "beta", "utf8");
  await writeFile(path.join(workspace, "image.bin"), "\u0000beta", "utf8");

  const result = await runTool("search_code", { pattern: "beta" }, ctx);

  assert.equal(result.output, "No matches found");
});

test("search_code stops at maxResults and says so", async () => {
  const ctx = { workspace };
  await writeFile(path.join(workspace, "many.txt"), "match\n".repeat(10), "utf8");

  const result = await runTool("search_code", { pattern: "match", maxResults: 3 }, ctx);

  const lines = result.output.split("\n").filter((line) => line.startsWith("many.txt:"));
  assert.equal(lines.length, 3);
  assert.match(result.output, /stopped at 3 matches/);
});

test("search_code respects ignoreCase", async () => {
  const ctx = { workspace };
  await writeFile(path.join(workspace, "a.txt"), "beta\n", "utf8");

  const strict = await runTool("search_code", { pattern: "Beta", ignoreCase: false }, ctx);
  assert.equal(strict.output, "No matches found");

  const loose = await runTool("search_code", { pattern: "Beta" }, ctx);
  assert.equal(loose.output, "a.txt:1: beta");
});

test("search_code reports an invalid regular expression", async () => {
  const result = await runTool("search_code", { pattern: "(" }, { workspace });
  assert.equal(result.isError, true);
  assert.match(result.output, /Invalid regular expression/);
});

test("search_code cannot search outside the workspace", async () => {
  const result = await runTool("search_code", { pattern: "x", path: ".." }, { workspace });
  assert.equal(result.isError, true);
  assert.match(result.output, /outside the workspace/);
});

test("run_command returns the command output", async () => {
  const result = await runTool("run_command", { command: "node -e \"console.log('hello')\"" }, { workspace });
  assert.equal(result.isError, false);
  assert.equal(result.output.trim(), "hello");
});

test("run_command runs inside the workspace", async () => {
  const result = await runTool(
    "run_command",
    { command: 'node -e "console.log(process.cwd())"' },
    { workspace },
  );
  assert.equal(result.isError, false);
  assert.equal(await realpath(result.output.trim()), await realpath(workspace));
});

test("run_command reports a non-zero exit code as an error", async () => {
  const result = await runTool("run_command", { command: 'node -e "process.exit(3)"' }, { workspace });
  assert.equal(result.isError, true);
  assert.match(result.output, /exited with code 3/);
});

test("run_command stops a command that runs too long", async () => {
  const result = await runTool(
    "run_command",
    { command: 'node -e "setTimeout(() => {}, 10000)"', timeoutSeconds: 1 },
    { workspace },
  );
  assert.equal(result.isError, true);
  assert.match(result.output, /timed out/);
});

test("run_command hides secret environment variables", async () => {
  process.env.AGENT_TEST_SECRET_KEY = "super-secret";
  try {
    const result = await runTool(
      "run_command",
      { command: "node -e \"console.log(process.env.AGENT_TEST_SECRET_KEY ?? 'missing')\"" },
      { workspace },
    );
    assert.equal(result.isError, false);
    assert.equal(result.output.trim(), "missing");
  } finally {
    delete process.env.AGENT_TEST_SECRET_KEY;
  }
});

test("truncateMiddle keeps the start and the end", () => {
  const text = "a".repeat(100) + "z".repeat(100);
  const shortened = truncateMiddle(text, 50);
  assert.ok(shortened.startsWith("a"));
  assert.ok(shortened.endsWith("z"));
  assert.match(shortened, /truncated/);
});

test("private files are excluded from listing, reading and search", async () => {
  await writeFile(path.join(workspace, ".env.local"), "private value");
  await mkdir(path.join(workspace, ".agent-data"));
  await writeFile(path.join(workspace, ".agent-data", "history.txt"), "private value");
  assert.equal((await runTool("list_files", {}, { workspace })).output, "(empty directory)");
  assert.equal(
    (await runTool("search_code", { pattern: "private" }, { workspace })).output,
    "No matches found",
  );
  assert.ok((await runTool("read_file", { path: ".env.local" }, { workspace })).isError);
});

test("dangling symlink writes are refused", { skip: process.platform === "win32" }, async () => {
  await symlink(path.join(workspace, "..", "missing.txt"), path.join(workspace, "dangling"));
  const result = await runTool("write_file", { path: "dangling", content: "test" }, { workspace });
  assert.match(result.output, /symbolic link/);
});

test("Docker receives a single command argument and a read-only mount", () => {
  const args = containerArgs("example", workspace, "node -v && echo hi");
  assert.ok(args.includes("--network=none"));
  assert.ok(args.includes("--read-only"));
  assert.ok(args.includes("--pull=never"));
  assert.ok(args.includes("type=bind,source=" + workspace + ",target=/workspace,readonly"));
  assert.deepEqual(args.slice(-3), ["sh", "-c", "node -v && echo hi"]);
});

test("aborting a running command stops it promptly", { timeout: 6000 }, async () => {
  const controller = new AbortController();
  const promise = runTool(
    "run_command",
    { command: 'node -e "setTimeout(() => {}, 20000)"' },
    { workspace, signal: controller.signal },
  );
  setTimeout(() => controller.abort(), 200);
  const result = await promise;
  assert.ok(result.isError);
  assert.match(result.output, /abort/i);
});
