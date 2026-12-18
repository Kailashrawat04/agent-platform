import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { runAgent } from "@platform/agent-core";
import type { Event } from "@platform/protocol";
import { createDemoProvider } from "./demo.js";
import { formatEvent } from "./render.js";

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "cli-test-"));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

const base = { sessionId: "s1", timestamp: 0 };

test("formatEvent prints a tool call on one line", () => {
  const event: Event = {
    ...base,
    type: "tool.requested",
    toolCallId: "t1",
    name: "read_file",
    input: { path: "a.txt" },
  };
  assert.equal(formatEvent(event), '[tool] read_file {"path":"a.txt"}');
});

test("formatEvent flags errors and shortens long output", () => {
  const event: Event = {
    ...base,
    type: "tool.completed",
    toolCallId: "t1",
    output: "x".repeat(500),
    isError: true,
  };
  const line = formatEvent(event);
  assert.ok(line);
  assert.ok(line.startsWith("[result] error: "));
  assert.ok(line.endsWith("..."));
  assert.ok(line.length < 260);
});

test("formatEvent leaves approval requests to the approval prompt", () => {
  const event: Event = {
    ...base,
    type: "approval.requested",
    requestId: "r1",
    toolCallId: "t1",
    reason: "write_file wants write access",
  };
  assert.equal(formatEvent(event), undefined);
});

test("the demo agent creates and reads a file end to end", async () => {
  let approvals = 0;

  const result = await runAgent("demo", {
    provider: createDemoProvider("demo-test.txt"),
    workspace,
    requestApproval: async () => {
      approvals += 1;
      return true;
    },
  });

  assert.equal(result.stopped, "completed");
  assert.equal(result.iterations, 4);
  assert.equal(approvals, 1);
  assert.match(result.finalText, /demo-test\.txt/);
  assert.equal(
    await readFile(path.join(workspace, "demo-test.txt"), "utf8"),
    "Hello from the demo agent!\n",
  );
});

test("the demo agent writes nothing when the user denies approval", async () => {
  const result = await runAgent("demo", {
    provider: createDemoProvider("demo-test.txt"),
    workspace,
    requestApproval: async () => false,
  });

  assert.equal(result.stopped, "completed");
  await assert.rejects(access(path.join(workspace, "demo-test.txt")));
});
