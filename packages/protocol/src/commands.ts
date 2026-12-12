import { z } from "zod";

export const StartSessionCommand = z.object({
  type: z.literal("start_session"),
  workspacePath: z.string(),
  task: z.string(),
});

export const SendMessageCommand = z.object({
  type: z.literal("send_message"),
  sessionId: z.string(),
  text: z.string(),
});

export const ApprovalCommand = z.object({
  type: z.literal("approve"),
  sessionId: z.string(),
  requestId: z.string(),
  allow: z.boolean(),
});

export const CancelCommand = z.object({
  type: z.literal("cancel"),
  sessionId: z.string(),
});

export const Command = z.discriminatedUnion("type", [
  StartSessionCommand,
  SendMessageCommand,
  ApprovalCommand,
  CancelCommand,
]);

export type Command = z.infer<typeof Command>;
