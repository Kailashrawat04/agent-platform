import { createProvider, isProviderName } from "./factory.js";

const name = process.argv[2] ?? "";
try {
  if (!isProviderName(name) || name === "demo") {
    throw new Error("Usage: pnpm smoke <compatible|anthropic|openrouter>");
  }
  const provider = createProvider(name);
  const reply = await provider.complete({
    messages: [{ role: "user", content: "Call the ping tool once with no arguments." }],
    tools: [
      { name: "ping", description: "Check connectivity.", inputSchema: { type: "object", properties: {} } },
    ],
    maxTokens: 512,
  });
  if (!reply.content.some((block) => block.type === "tool_use" && block.name === "ping")) {
    throw new Error("Connected, but the model did not call ping. Check support for tool calls.");
  }
  console.log("Connected. Tool calling works.", reply.usage);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
