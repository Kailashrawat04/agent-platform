import Anthropic from "@anthropic-ai/sdk";
import type {
  CompletionRequest,
  CompletionResponse,
  LLMProvider,
  Message,
  StopReason,
  TextBlock,
  ToolDefinition,
  ToolUseBlock,
} from "./types.js";

export const DEFAULT_MODEL = "claude-sonnet-5-5";
const DEFAULT_MAX_TOKENS = 8192;

export interface AnthropicProviderOptions {
  /** Defaults to the ANTHROPIC_API_KEY environment variable. */
  apiKey?: string;
  /** Defaults to the AGENT_MODEL environment variable, then DEFAULT_MODEL. */
  model?: string;
  maxRetries?: number;
  timeoutMs?: number;
}

export function toSdkMessages(messages: Message[]): Anthropic.MessageParam[] {
  return messages.map((message): Anthropic.MessageParam => {
    if (typeof message.content === "string") {
      return { role: message.role, content: message.content };
    }
    return {
      role: message.role,
      content: message.content.map((block): Anthropic.ContentBlockParam => {
        switch (block.type) {
          case "text":
            return { type: "text", text: block.text };
          case "tool_use":
            return { type: "tool_use", id: block.id, name: block.name, input: block.input };
          case "tool_result":
            return {
              type: "tool_result",
              tool_use_id: block.toolUseId,
              content: block.content,
              is_error: block.isError ?? false,
            };
        }
      }),
    };
  });
}

function toSdkTool(tool: ToolDefinition): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema as Anthropic.Tool["input_schema"],
  };
}

export function mapStopReason(reason: string | null | undefined): StopReason {
  switch (reason) {
    case "end_turn":
    case "tool_use":
    case "max_tokens":
      return reason;
    default:
      return "other";
  }
}

export function fromSdkResponse(response: Anthropic.Message): CompletionResponse {
  const content: Array<TextBlock | ToolUseBlock> = [];
  for (const block of response.content) {
    if (block.type === "text") {
      content.push({ type: "text", text: block.text });
    } else if (block.type === "tool_use") {
      content.push({
        type: "tool_use",
        id: block.id,
        name: block.name,
        input: (block.input ?? {}) as Record<string, unknown>,
      });
    }
  }
  return {
    content,
    stopReason: mapStopReason(response.stop_reason),
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  };
}

export class AnthropicProvider implements LLMProvider {
  private readonly client: Anthropic;
  private readonly model: string;

  constructor(options: AnthropicProviderOptions = {}) {
    this.model = options.model ?? process.env.AGENT_MODEL ?? DEFAULT_MODEL;
    this.client = new Anthropic({
      apiKey: options.apiKey,
      maxRetries: options.maxRetries ?? 3,
      timeout: options.timeoutMs ?? 120_000,
    });
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const response = await this.client.messages.create(
      {
        model: this.model,
        max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
        ...(request.system ? { system: request.system } : {}),
        ...(request.tools && request.tools.length > 0
          ? { tools: request.tools.map(toSdkTool) }
          : {}),
        messages: toSdkMessages(request.messages),
      },
      { signal: request.signal },
    );
    return fromSdkResponse(response);
  }
}
