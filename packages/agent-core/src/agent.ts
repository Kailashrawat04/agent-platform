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
import { modelContext, type Turn } from "./context.js";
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
  providerName?: string;
  parentId?: string;
  history?: Turn[];
  contextChars?: number;
  /** Applications disable shell access unless explicitly enabled by the operator. */
  shell?: "off" | "ask" | "docker";
  maxIterations?: number;
  policy?: Policy;
  onEvent?: (event: Event) => void;
  signal?: AbortSignal;
  /** Use a caller-chosen session id, for example to key saved sessions and checkpoints. */
  sessionId?: string;
  /** Called with the absolute path just before a tool creates or changes a file. */
  onBeforeWrite?: (absolutePath: string, nextContent: string) => Promise<void>;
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
  const definitions = tools
    .filter((t) => options.shell !== "off" || t.permission !== "execute")
    .map(toToolDefinition);
  const totals = { iterations: 0, inputTokens: 0, outputTokens: 0 };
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
      let decision = policy(tool, call.input);
      if (tool.permission === "execute" && options.shell) {
        if (options.shell === "off") decision = "deny";
        else if (decision === "allow") decision = "ask";
      }
      if (decision === "deny") {
        return completeCall(call.id, {
          output: `${call.name} is not allowed by policy.`,
          isError: true,
        });
      }
      if (decision === "ask") {
        const requestId = randomUUID();
        const reason =
          tool.permission === "execute"
            ? options.shell === "docker"
              ? "Run inside Docker with read access to the whole project?"
              : "Run on your computer with your user permissions?"
            : `${call.name} wants ${tool.permission} access`;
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

    options.signal?.throwIfAborted();
    return completeCall(
      call.id,
      await runTool(call.name, call.input, {
        workspace: options.workspace,
        onBeforeWrite: options.onBeforeWrite,
        isolated: options.shell === "docker",
        signal: options.signal,
      }),
    );
  };

  emit({
    type: "session.started",
    task,
    workspace: options.workspace,
    provider: options.providerName,
    parentId: options.parentId,
  });
  const cancelled = () => {
    emit({ type: "session.failed", error: "Cancelled", ...totals });
    return finish("aborted", totals.iterations);
  };

  try {
    for (let iteration = 1; iteration <= maxIterations; iteration++) {
      if (options.signal?.aborted) return cancelled();
      totals.iterations = iteration;

      const response = await options.provider.complete({
        system: options.system ?? DEFAULT_SYSTEM_PROMPT,
        messages: modelContext(options.history ?? [], messages, options.contextChars),
        tools: definitions,
        signal: options.signal,
      });
      totals.inputTokens += response.usage.inputTokens;
      totals.outputTokens += response.usage.outputTokens;
      if (options.signal?.aborted) return cancelled();
      if (response.stopReason === "max_tokens")
        throw new Error("Model output was cut off. Try a smaller task.");
      if (!response.content.length) throw new Error("The provider returned an empty response");
      messages.push({ role: "assistant", content: response.content });

      const text = response.content
        .filter(isText)
        .map((block) => block.text)
        .join("\n");
      if (text) {
        finalText = text;
        emit({ type: "agent.message", text });
      }

      const calls = response.content.filter(isToolUse);
      if (calls.length === 0) {
        emit({ type: "session.completed", ...totals });
        return finish("completed", iteration);
      }

      const results: ToolResultBlock[] = [];
      for (const call of calls) {
        if (options.signal?.aborted) return cancelled();
        results.push(await executeToolCall(call));
        if (options.signal?.aborted) return cancelled();
      }
      messages.push({ role: "user", content: results });
    }

    emit({ type: "session.failed", ...totals, error: `Stopped after ${maxIterations} iterations` });
    return finish("max_iterations", maxIterations);
  } catch (error) {
    if (options.signal?.aborted) return cancelled();
    emit({
      ...totals,
      type: "session.failed",
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}
