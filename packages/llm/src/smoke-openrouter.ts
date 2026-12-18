import { createOpenRouterProvider } from "./openai-compatible.js";

const provider = createOpenRouterProvider();

const hello = await provider.complete({
  messages: [{ role: "user", content: "Reply with the single word: ready" }],
  maxTokens: 50,
});
console.log("Text reply:", JSON.stringify(hello.content));
console.log("Usage:", hello.usage);

const withTool = await provider.complete({
  messages: [{ role: "user", content: "Read the file package.json." }],
  tools: [
    {
      name: "read_file",
      description: "Read a text file",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
    },
  ],
  maxTokens: 200,
});
console.log("Stop reason:", withTool.stopReason);
console.log(JSON.stringify(withTool.content, null, 2));
