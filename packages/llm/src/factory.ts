import { AnthropicProvider } from "./anthropic.js";
import { createDemoProvider } from "./demo.js";
import { createOpenRouterProvider } from "./openai-compatible.js";
import type { LLMProvider } from "./types.js";

export const PROVIDER_NAMES = ["demo", "openrouter", "anthropic"] as const;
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
      return new AnthropicProvider();
  }
}
