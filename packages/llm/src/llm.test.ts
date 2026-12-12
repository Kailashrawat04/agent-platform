import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { fromSdkResponse, toSdkMessages } from "./anthropic.js";
import { FakeProvider, textResponse, toolUseResponse } from "./fake.js";

test("toSdkMessages converts tool results to the SDK format", () => {
  const converted = toSdkMessages([
    { role: "user", content: "hi" },
    {
      role: "assistant",
      content: [{ type: "tool_use", id: "t1", name: "read_file", input: { path: "a.txt" } }],
    },
    {
      role: "user",
      content: [{ type: "tool_result", toolUseId: "t1", content: "file text", isError: true }],
    },
  ]);
  assert.deepEqual(converted, [
    { role: "user", content: "hi" },
    {
      role: "assistant",
      content: [{ type: "tool_use", id: "t1", name: "read_file", input: { path: "a.txt" } }],
    },
    {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: "t1", content: "file text", is_error: true }],
    },
  ]);
});

test("fromSdkResponse keeps text and tool calls and ignores other blocks", () => {
  const response = {
    content: [
      { type: "thinking", thinking: "..." },
      { type: "text", text: "Reading the file." },
      { type: "tool_use", id: "t1", name: "read_file", input: { path: "a.txt" } },
    ],
    stop_reason: "tool_use",
    usage: { input_tokens: 10, output_tokens: 5 },
  } as unknown as Anthropic.Message;

  const result = fromSdkResponse(response);
  assert.deepEqual(result.content, [
    { type: "text", text: "Reading the file." },
    { type: "tool_use", id: "t1", name: "read_file", input: { path: "a.txt" } },
  ]);
  assert.equal(result.stopReason, "tool_use");
  assert.deepEqual(result.usage, { inputTokens: 10, outputTokens: 5 });
});

test("fromSdkResponse maps unknown stop reasons to other", () => {
  const response = {
    content: [],
    stop_reason: "pause_turn",
    usage: { input_tokens: 1, output_tokens: 1 },
  } as unknown as Anthropic.Message;
  assert.equal(fromSdkResponse(response).stopReason, "other");
});

test("FakeProvider replays its script in order and records requests", async () => {
  const provider = new FakeProvider([
    toolUseResponse("t1", "read_file", { path: "a.txt" }),
    textResponse("done"),
  ]);

  const first = await provider.complete({ messages: [{ role: "user", content: "go" }] });
  assert.equal(first.stopReason, "tool_use");

  const second = await provider.complete({ messages: [] });
  assert.equal(second.stopReason, "end_turn");
  assert.equal(provider.requests.length, 2);

  await assert.rejects(() => provider.complete({ messages: [] }), /script is empty/);
});
