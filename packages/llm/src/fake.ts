import type { CompletionRequest, CompletionResponse, LLMProvider } from "./types.js";

const noUsage = { inputTokens: 0, outputTokens: 0 };

export function textResponse(text: string): CompletionResponse {
  return { content: [{ type: "text", text }], stopReason: "end_turn", usage: noUsage };
}

export function toolUseResponse(
  id: string,
  name: string,
  input: Record<string, unknown>,
): CompletionResponse {
  return {
    content: [{ type: "tool_use", id, name, input }],
    stopReason: "tool_use",
    usage: noUsage,
  };
}

/** A provider that replays a fixed script of responses. Used for tests and offline development. */
export class FakeProvider implements LLMProvider {
  readonly requests: CompletionRequest[] = [];
  private readonly queue: CompletionResponse[];

  constructor(script: CompletionResponse[]) {
    this.queue = [...script];
  }

  async complete(request: CompletionRequest): Promise<CompletionResponse> {
    this.requests.push({ ...request, messages: [...request.messages] });
    const next = this.queue.shift();
    if (!next) throw new Error("FakeProvider script is empty");
    return next;
  }
}
