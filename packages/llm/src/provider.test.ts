import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { once } from "node:events";
import { AnthropicProvider } from "./anthropic.js";
import { OpenAICompatibleProvider } from "./openai-compatible.js";
import { createProvider } from "./factory.js";

async function localApi(
  respond: (request: IncomingMessage, body: string) => [number, unknown],
  run: (url: string) => Promise<void>,
) {
  const server = createServer(async (request, res) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const [status, data] = respond(request, body);
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await run("http://127.0.0.1:" + address.port);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test("Chat Completions retries a temporary error, sends a tool result and reads usage", async () => {
  const calls: Array<{ path?: string; auth?: string; body: string }> = [];
  await localApi(
    (req, body) => {
      calls.push({ path: req.url, auth: req.headers.authorization, body });
      if (calls.length === 1) return [429, {}];
      return [
        200,
        {
          choices: [{ message: { content: "hello" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 8, completion_tokens: 1 },
        },
      ];
    },
    async (url) => {
      const client = new OpenAICompatibleProvider({ baseUrl: url + "/v1/", apiKey: "test", model: "mock" });
      const result = await client.complete({
        messages: [
          { role: "user", content: "read file" },
          {
            role: "assistant",
            content: [{ type: "tool_use", id: "f", name: "read_file", input: { path: "a" } }],
          },
          { role: "user", content: [{ type: "tool_result", toolUseId: "f", content: "hi" }] },
        ],
      });
      assert.equal(calls.length, 2);
      assert.equal(calls[1]?.path, "/v1/chat/completions");
      assert.equal(calls[1]?.auth, "Bearer test");
      assert.deepEqual(JSON.parse(calls[1]!.body).messages.at(-1), {
        role: "tool",
        tool_call_id: "f",
        content: "hi",
      });
      assert.deepEqual(result.usage, { inputTokens: 8, outputTokens: 1 });
    },
  );
});

test("Anthropic SDK makes a local Messages API request with tool definitions", async () => {
  let received = "",
    target = "";
  await localApi(
    (req, body) => {
      received = body;
      target = req.url ?? "";
      return [
        200,
        {
          id: "m1",
          role: "assistant",
          type: "message",
          model: "mock",
          stop_reason: "tool_use",
          content: [{ type: "tool_use", name: "ping", id: "ping1", input: {} }],
          usage: { input_tokens: 3, output_tokens: 2 },
        },
      ];
    },
    async (url) => {
      const before = process.env.ANTHROPIC_BASE_URL;
      process.env.ANTHROPIC_BASE_URL = url;
      try {
        const client = new AnthropicProvider({ apiKey: "test", model: "mock", maxRetries: 0 });
        const result = await client.complete({
          messages: [{ role: "user", content: "hello" }],
          tools: [{ name: "ping", description: "check", inputSchema: { type: "object" } }],
        });
        assert.equal(target, "/v1/messages");
        assert.equal(JSON.parse(received).tools[0].name, "ping");
        assert.equal(result.content[0]?.type, "tool_use");
        assert.equal(result.usage.inputTokens, 3);
      } finally {
        if (before === undefined) delete process.env.ANTHROPIC_BASE_URL;
        else process.env.ANTHROPIC_BASE_URL = before;
      }
    },
  );
});

test("compatible local endpoints work without a key and malformed arguments fail closed", async () => {
  let auth: string | undefined;
  await localApi(
    (req) => {
      auth = req.headers.authorization;
      return [
        200,
        {
          choices: [
            { message: { tool_calls: [{ id: "1", function: { name: "test", arguments: "{broken" } }] } },
          ],
        },
      ];
    },
    async (url) => {
      const saved = { ...process.env };
      try {
        process.env.OPENAI_BASE_URL = url;
        process.env.AGENT_MODEL = "local";
        delete process.env.OPENAI_API_KEY;
        await assert.rejects(createProvider("compatible").complete({ messages: [] }), SyntaxError);
        assert.equal(auth, undefined);
        process.env.OPENAI_BASE_URL = "http://example.invalid/";
        assert.throws(() => createProvider("compatible"), /HTTPS/);
      } finally {
        process.env = saved;
      }
    },
  );
});
