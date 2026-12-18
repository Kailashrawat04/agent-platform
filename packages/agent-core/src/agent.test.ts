import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { FakeProvider, textResponse, toolUseResponse } from "@platform/llm";
import type { LLMProvider } from "@platform/llm";
import { tools } from "@platform/tools";
import { runAgent, toToolDefinition } from "./index.js";

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), "agent-test-"));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

test("finishes immediately when the model answers without tools", async () => {
  const provider = new FakeProvider([textResponse("hello")]);

  const result = await runAgent("say hello", {
    provider,
    workspace,
    requestApproval: async () => true,
  });

  assert.equal(result.stopped, "completed");
  assert.equal(result.finalText, "hello");
  assert.equal(result.iterations, 1);
});

test("runs a read tool and sends the result back to the model", async () => {
  await writeFile(path.join(workspace, "a.txt"), "hello world", "utf8");
  const provider = new FakeProvider([
    toolUseResponse("t1", "read_file", { path: "a.txt" }),
    textResponse("done"),
  ]);

  const result = await runAgent("read a.txt", {
    provider,
    workspace,
    requestApproval: async () => true,
  });

  assert.equal(result.stopped, "completed");
  assert.deepEqual(provider.requests[1]?.messages.at(-1), {
    role: "user",
    content: [{ type: "tool_result", toolUseId: "t1", content: "hello world", isError: false }],
  });
});

test("does not ask for approval when only reading", async () => {
  await writeFile(path.join(workspace, "a.txt"), "x", "utf8");
  const provider = new FakeProvider([
    toolUseResponse("t1", "read_file", { path: "a.txt" }),
    textResponse("done"),
  ]);
  let approvals = 0;

  await runAgent("read", {
    provider,
    workspace,
    requestApproval: async () => {
      approvals += 1;
      return true;
    },
  });

  assert.equal(approvals, 0);
});

test("skips a write and tells the model when the user denies it", async () => {
  const provider = new FakeProvider([
    toolUseResponse("t1", "write_file", { path: "new.txt", content: "secret" }),
    textResponse("ok"),
  ]);

  await runAgent("write a file", {
    provider,
    workspace,
    requestApproval: async () => false,
  });

  await assert.rejects(access(path.join(workspace, "new.txt")));
  const lastMessage = provider.requests[1]?.messages.at(-1);
  assert.match(JSON.stringify(lastMessage), /denied/);
});

test("performs a write after the user approves it", async () => {
  const provider = new FakeProvider([
    toolUseResponse("t1", "write_file", { path: "new.txt", content: "hello" }),
    textResponse("ok"),
  ]);
  let approvals = 0;

  await runAgent("write a file", {
    provider,
    workspace,
    requestApproval: async () => {
      approvals += 1;
      return true;
    },
  });

  assert.equal(approvals, 1);
  assert.equal(await readFile(path.join(workspace, "new.txt"), "utf8"), "hello");
});

test("stops when the iteration limit is reached", async () => {
  const provider = new FakeProvider([
    toolUseResponse("t1", "list_files", {}),
    toolUseResponse("t2", "list_files", {}),
    toolUseResponse("t3", "list_files", {}),
  ]);

  const result = await runAgent("loop forever", {
    provider,
    workspace,
    maxIterations: 2,
    requestApproval: async () => true,
  });

  assert.equal(result.stopped, "max_iterations");
  assert.equal(provider.requests.length, 2);
});

test("emits events in order", async () => {
  await writeFile(path.join(workspace, "a.txt"), "x", "utf8");
  const provider = new FakeProvider([
    toolUseResponse("t1", "read_file", { path: "a.txt" }),
    textResponse("done"),
  ]);
  const types: string[] = [];

  await runAgent("read", {
    provider,
    workspace,
    requestApproval: async () => true,
    onEvent: (event) => types.push(event.type),
  });

  assert.deepEqual(types, [
    "session.started",
    "tool.requested",
    "tool.completed",
    "agent.message",
    "session.completed",
  ]);
});

test("reports an unknown tool back to the model instead of crashing", async () => {
  const provider = new FakeProvider([
    toolUseResponse("t1", "nope", {}),
    textResponse("done"),
  ]);

  const result = await runAgent("use a missing tool", {
    provider,
    workspace,
    requestApproval: async () => true,
  });

  assert.equal(result.stopped, "completed");
  assert.match(JSON.stringify(provider.requests[1]?.messages.at(-1)), /Unknown tool/);
});

test("emits session.failed and rethrows when the provider fails", async () => {
  const failing: LLMProvider = {
    complete: async () => {
      throw new Error("network down");
    },
  };
  const types: string[] = [];

  await assert.rejects(
    runAgent("go", {
      provider: failing,
      workspace,
      requestApproval: async () => true,
      onEvent: (event) => types.push(event.type),
    }),
    /network down/,
  );

  assert.deepEqual(types, ["session.started", "session.failed"]);
});

test("toToolDefinition converts a zod schema to JSON Schema", () => {
  const readFile = tools.find((tool) => tool.name === "read_file");
  assert.ok(readFile);

  const definition = toToolDefinition(readFile);
  const schema = definition.inputSchema as {
    type?: string;
    properties?: Record<string, unknown>;
    required?: string[];
  };

  assert.equal(definition.name, "read_file");
  assert.equal(schema.type, "object");
  assert.ok(schema.properties && "path" in schema.properties);
  assert.deepEqual(schema.required, ["path"]);
});
