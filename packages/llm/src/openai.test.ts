import assert from "node:assert/strict";
import { test } from "node:test";
import { fromOpenAIResponse, toOpenAIMessages } from "./openai-compatible.js";

test("toOpenAIMessages converts a tool round trip", () => {
  const converted = toOpenAIMessages("be brief", [
    { role: "user", content: "read a.txt" },
    {
      role: "assistant",
      content: [
        { type: "text", text: "Reading." },
        { type: "tool_use", id: "t1", name: "read_file", input: { path: "a.txt" } },
      ],
    },
    {
      role: "user",
      content: [{ type: "tool_result", toolUseId: "t1", content: "hello", isError: false }],
    },
  ]);
  assert.deepEqual(converted, [
    { role: "system", content: "be brief" },
    { role: "user", content: "read a.txt" },
    {
      role: "assistant",
      content: "Reading.",
      tool_calls: [
        {
          id: "t1",
          type: "function",
          function: { name: "read_file", arguments: JSON.stringify({ path: "a.txt" }) },
        },
      ],
    },
    { role: "tool", tool_call_id: "t1", content: "hello" },
  ]);
});

test("toOpenAIMessages marks failed tool results as errors", () => {
  const converted = toOpenAIMessages(undefined, [
    {
      role: "user",
      content: [{ type: "tool_result", toolUseId: "t1", content: "not found", isError: true }],
    },
  ]);
  assert.deepEqual(converted, [{ role: "tool", tool_call_id: "t1", content: "Error: not found" }]);
});

test("fromOpenAIResponse reads a plain text answer", () => {
  const result = fromOpenAIResponse({
    choices: [{ message: { content: "done" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 7, completion_tokens: 2 },
  });
  assert.deepEqual(result.content, [{ type: "text", text: "done" }]);
  assert.equal(result.stopReason, "end_turn");
  assert.deepEqual(result.usage, { inputTokens: 7, outputTokens: 2 });
});

test("fromOpenAIResponse reads tool calls", () => {
  const result = fromOpenAIResponse({
    choices: [
      {
        message: {
          content: null,
          tool_calls: [
            {
              id: "c1",
              type: "function",
              function: { name: "read_file", arguments: '{"path":"a.txt"}' },
            },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
  });
  assert.deepEqual(result.content, [
    { type: "tool_use", id: "c1", name: "read_file", input: { path: "a.txt" } },
  ]);
  assert.equal(result.stopReason, "tool_use");
});

test("fromOpenAIResponse survives malformed tool arguments", () => {
  const result = fromOpenAIResponse({
    choices: [
      {
        message: {
          tool_calls: [
            { id: "c1", type: "function", function: { name: "read_file", arguments: "{oops" } },
          ],
        },
        finish_reason: "tool_calls",
      },
    ],
  });
  assert.deepEqual(result.content, [{ type: "tool_use", id: "c1", name: "read_file", input: {} }]);
});

test("fromOpenAIResponse throws when there are no choices", () => {
  assert.throws(() => fromOpenAIResponse({}), /no choices/);
});
