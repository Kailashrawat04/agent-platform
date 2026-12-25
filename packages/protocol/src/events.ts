import { z } from "zod";

const base = { sessionId: z.string(), timestamp: z.number() };

const totals = {
  iterations: z.number().optional(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
};

export const Event = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("session.started"),
    task: z.string().optional(),
    workspace: z.string().optional(),
    provider: z.string().optional(),
    parentId: z.string().optional(),
  }),
  z.object({ ...base, type: z.literal("agent.message"), text: z.string() }),
  z.object({
    ...base,
    type: z.literal("tool.requested"),
    toolCallId: z.string(),
    name: z.string(),
    input: z.record(z.unknown()),
  }),
  z.object({
    ...base,
    type: z.literal("approval.requested"),
    requestId: z.string(),
    toolCallId: z.string(),
    reason: z.string(),
  }),
  z.object({
    ...base,
    type: z.literal("tool.completed"),
    toolCallId: z.string(),
    output: z.string(),
    isError: z.boolean(),
  }),
  z.object({ ...base, ...totals, type: z.literal("session.completed") }),
  z.object({ ...base, ...totals, type: z.literal("session.failed"), error: z.string() }),
]);

export type Event = z.infer<typeof Event>;
