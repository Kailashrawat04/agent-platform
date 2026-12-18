import { randomUUID } from "node:crypto";
import type {
  ContentBlock,
  LLMProvider,
  Message,
  TextBlock,
  ToolResultBlock,
  ToolUseBlock,
} from "@platform/llm";
import type { Event } from "@platform/protocol";
import { getTool, runTool, tools } from "@platform/tools";
import type { ToolResult } from "@platform/tools";
import { toToolDefinition } from "./definitions.js";
import { defaultPolicy } from "./policy.js";
import type { Policy } from "./policy.js";
import { DEFAULT_SYSTEM_PROMPT } from "./prompt.js";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type EventBody = DistributiveOmit<Event, "sessionId" | "timestamp">;

export interface ApprovalRequest {
  requestId: string;
  toolCallId: string;
  name: string;
  input: Record<string, unknown>;
  reason: string;
}

export interface AgentOptions {
  provider: LLMProvider;
  workspace: string;
  /** Called when a tool needs approval. Return true to allow it. */
  requestApproval: (request: ApprovalRequest) => Promise<boolean>;
  system?: string;
  maxIterations?: number;
  policy?: Policy;
  onEvent?: (event: Event) => void;
  signal?: AbortSignal;
  /** Use a caller-chosen session id, for example to key saved sessions and checkpoints. */
  sessionId?: string;
  /** Called with the absolute path just before a tool creates or changes a file. */
  onBeforeWrite?: (absolutePath: string) => Promise<void>;
}

export interface AgentResult {
  sessionId: string;
  stopped: "completed" | "max_iterations" | "aborted";
  finalText: string;
  iterations: number;
  messages: Message[];
}

function isText(block: ContentBlock): block is TextBlock {
  return block.type === "text";
}

function isToolUse(block: ContentBlock): block is ToolUseBlock {
  return block.type === "tool_use";
}

export async function runAgent(task: string, options: AgentOptions): Promise<AgentResult> {
  const sessionId = options.sessionId ?? randomUUID();
  const policy = options.policy ?? defaultPolicy;
  const maxIterations = options.maxIterations ?? 20;
  const definitions = tools.map(toToolDefinition);
  const messages: Message[] = [{ role: "user", content: task }];
  let finalText = "";

  const emit = (body: EventBody): void => {
    options.onEvent?.({ ...body, sessionId, timestamp: Date.now() } as Event);
  };

  const finish = (stopped: AgentResult["stopped"], iterations: number): AgentResult => ({
    sessionId,
    stopped,
    finalText,
    iterations,
    messages,
  });

  const completeCall = (toolCallId: string, result: ToolResult): ToolResultBlock => {
    emit({ type: "tool.completed", toolCallId, output: result.output, isError: result.isError });
    return {
      type: "tool_result",
      toolUseId: toolCallId,
      content: result.output,
      isError: result.isError,
    };
  };

  const executeToolCall = async (call: ToolUseBlock): Promise<ToolResultBlock> => {
    emit({ type: "tool.requested", toolCallId: call.id, name: call.name, input: call.input });

    const tool = getTool(call.name);
    if (tool) {
      const decision = policy(tool, call.input);
      if (decision === "deny") {
        return completeCall(call.id, {
          output: `${call.name} is not allowed by policy.`,
          isError: true,
        });
      }
      if (decision === "ask") {
        const requestId = randomUUID();
        const reason = `${call.name} wants ${tool.permission} access`;
        emit({ type: "approval.requested", requestId, toolCallId: call.id, reason });
        const approved = await options.requestApproval({
          requestId,
          toolCallId: call.id,
          name: call.name,
          input: call.input,
          reason,
        });
        if (!approved) {
          return completeCall(call.id, {
            output: "The user denied this tool call.",
            isError: true,
          });
        }
      }
    }

    return completeCall(
      call.id,
      await runTool(call.name, call.input, {
        workspace: options.workspace,
        onBeforeWrite: options.onBeforeWrite,
      }),
    );
  };

  emit({ type: "session.started" });

  try {
    for (let iteration = 1; iteration <= maxIterations; iteration++) {
      if (options.signal?.aborted) {
        emit({ type: "session.failed", error: "Cancelled" });
        return finish("aborted", iteration - 1);
      }

      const response = await options.provider.complete({
        system: options.system ?? DEFAULT_SYSTEM_PROMPT,
        messages: [...messages],
        tools: definitions,
        signal: options.signal,
      });
      messages.push({ role: "assistant", content: response.content });

      const text = response.content.filter(isText).map((block) => block.text).join("\n");
      if (text) {
        finalText = text;
        emit({ type: "agent.message", text });
      }

      const calls = response.content.filter(isToolUse);
      if (calls.length === 0) {
        emit({ type: "session.completed" });
        return finish("completed", iteration);
      }

      const results: ToolResultBlock[] = [];
      for (const call of calls) {
        results.push(await executeToolCall(call));
      }
      messages.push({ role: "user", content: results });
    }

    emit({ type: "session.failed", error: `Stopped after ${maxIterations} iterations` });
    return finish("max_iterations", maxIterations);
  } catch (error) {
    emit({
      type: "session.failed",
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
