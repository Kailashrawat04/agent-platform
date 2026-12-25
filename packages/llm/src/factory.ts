import { AnthropicProvider } from "./anthropic.js";
import { createDemoProvider } from "./demo.js";
import { createOpenRouterProvider, OpenAICompatibleProvider } from "./openai-compatible.js";
import type { LLMProvider } from "./types.js";

export const PROVIDER_NAMES = ["demo", "openrouter", "anthropic", "compatible"] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

export function isProviderName(value: string): value is ProviderName {
  return (PROVIDER_NAMES as readonly string[]).includes(value);
}

export function createProvider(name: ProviderName): LLMProvider {
  switch (name) {
    case "demo":
      return createDemoProvider();
    case "openrouter":
      return createOpenRouterProvider();
    case "anthropic":
      if (!process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY before starting the agent.");
      return new AnthropicProvider();
    case "compatible": {
      const model = process.env.AGENT_MODEL?.trim();
      if (!model) throw new Error("Set AGENT_MODEL to a tool-capable model ID.");
      const base = new URL(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1");
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
      if (
        base.username ||
        base.password ||
        base.search ||
        base.hash ||
        (base.protocol !== "https:" && !(local && base.protocol === "http:"))
      ) {
        throw new Error(
          "OPENAI_BASE_URL must be HTTPS or a local HTTP endpoint without credentials or query parameters.",
        );
      }
      const apiKey = process.env.OPENAI_API_KEY ?? "";
      if (!apiKey && !local) throw new Error("Set OPENAI_API_KEY before using a remote compatible endpoint.");
      return new OpenAICompatibleProvider({ model, apiKey, baseUrl: base.href });
    }
  }
}
