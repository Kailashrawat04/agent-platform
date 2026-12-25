import { setTimeout as sleep } from "node:timers/promises";
import type {
  CompletionRequest,
  CompletionResponse,
  ContentBlock,
  LLMProvider,
  Message,
  StopReason,
  TextBlock,
  ToolUseBlock,
} from "./types.js";

interface OpenAIToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type OpenAIMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: OpenAIToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface OpenAIChatResponse {
  choices?: Array<{
    message: { content?: string | null; tool_calls?: OpenAIToolCall[] };
    finish_reason?: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function isText(block: ContentBlock): block is TextBlock {
  return block.type === "text";
}

function isToolUse(block: ContentBlock): block is ToolUseBlock {
  return block.type === "tool_use";
}

export function toOpenAIMessages(system: string | undefined, messages: Message[]): OpenAIMessage[] {
  const out: OpenAIMessage[] = [];
  if (system) out.push({ role: "system", content: system });

  for (const message of messages) {
    if (typeof message.content === "string") {
      out.push({ role: message.role, content: message.content });
      continue;
    }

    if (message.role === "assistant") {
      const text = message.content
        .filter(isText)
        .map((block) => block.text)
        .join("");
      const calls: OpenAIToolCall[] = message.content.filter(isToolUse).map((block) => ({
        id: block.id,
        type: "function",
        function: { name: block.name, arguments: JSON.stringify(block.input) },
      }));
      out.push({
        role: "assistant",
        content: text || null,
        ...(calls.length > 0 ? { tool_calls: calls } : {}),
      });
      continue;
    }

    for (const block of message.content) {
      if (block.type === "tool_result") {
        out.push({
          role: "tool",
          tool_call_id: block.toolUseId,
          content: block.isError ? `Error: ${block.content}` : block.content,
        });
      }
    }
    const text = message.content
      .filter(isText)
      .map((block) => block.text)
      .join("");
    if (text) out.push({ role: "user", content: text });
  }
  return out;
}

function parseArguments(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || "{}");
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mapFinishReason(reason: string | null | undefined): StopReason {
  switch (reason) {
    case "stop":
      return "end_turn";
    case "tool_calls":
      return "tool_use";
    case "length":
      return "max_tokens";
    default:
      return "other";
  }
}

export function fromOpenAIResponse(data: OpenAIChatResponse): CompletionResponse {
  const choice = data.choices?.[0];
  if (!choice) throw new Error("Provider returned no choices");

  const content: Array<TextBlock | ToolUseBlock> = [];
  if (choice.message.content) {
    content.push({ type: "text", text: choice.message.content });
  }
  for (const call of choice.message.tool_calls ?? []) {
    content.push({
      type: "tool_use",
      id: call.id,
      name: call.function.name,
      input: parseArguments(call.function.arguments),
    });
  }

  const hasToolUse = content.some((block) => block.type === "tool_use");
  return {
    content,
    stopReason:
      choice.finish_reason === "length"
        ? "max_tokens"
        : hasToolUse
          ? "tool_use"
          : mapFinishReason(choice.finish_reason),
    usage: {
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
    },
  };
}

export interface OpenAICompatibleOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  maxRetries?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export class OpenAICompatibleProvider implements LLMProvider {
  constructor(private readonly options: OpenAICompatibleOptions) {}

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const { baseUrl, apiKey, model, headers } = this.options;
    const maxRetries = this.options.maxRetries ?? 3;
    const timeout = AbortSignal.timeout(this.options.timeoutMs ?? 120_000);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;

    const body = {
      model,
      max_tokens: request.maxTokens ?? 4096,
      messages: toOpenAIMessages(request.system, request.messages),
      ...(request.tools && request.tools.length > 0
        ? {
            tools: request.tools.map((tool) => ({
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.inputSchema,
              },
            })),
          }
        : {}),
    };

    for (let attempt = 0; ; attempt++) {
      const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          ...headers,
        },
        body: JSON.stringify(body),
        signal,
      });

      if (response.ok) {
        const data = (await response.json()) as OpenAIChatResponse;
        // Keep the public converter tolerant, but never execute broken tool calls.
        for (const call of data.choices?.[0]?.message?.tool_calls ?? []) {
          const args: unknown = JSON.parse(call.function.arguments || "{}");
          if (!call.id || !call.function.name || !args || typeof args !== "object" || Array.isArray(args)) {
            throw new Error("The provider returned an invalid tool call");
          }
        }
        return fromOpenAIResponse(data);
      }

      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < maxRetries) {
        await response.body?.cancel();
        await sleep(500 * 2 ** attempt, undefined, { signal });
        continue;
      }
      await response.body?.cancel();
      const hint =
        response.status === 401
          ? "Check the API key."
          : response.status === 429
            ? "Check quota or try again later."
            : "Check the endpoint and model settings.";
      throw new Error(`Provider error ${response.status}. ${hint}`);
    }
  }
}

export interface OpenRouterOptions {
  apiKey?: string;
  model?: string;
}

/** Reads OPENROUTER_API_KEY and AGENT_MODEL from the environment unless given directly. */
export function createOpenRouterProvider(options: OpenRouterOptions = {}): OpenAICompatibleProvider {
  const apiKey = options.apiKey ?? process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("Set the OPENROUTER_API_KEY environment variable first.");
  const model = options.model ?? process.env.AGENT_MODEL;
  if (!model) throw new Error("Set the AGENT_MODEL environment variable to an OpenRouter model id.");
  return new OpenAICompatibleProvider({
    baseUrl: "https://openrouter.ai/api/v1",
    apiKey,
    model,
  });
}
