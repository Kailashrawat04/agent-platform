import { AnthropicProvider, createOpenRouterProvider } from "@platform/llm";
import type { LLMProvider } from "@platform/llm";
import { createDemoProvider } from "./demo.js";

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
