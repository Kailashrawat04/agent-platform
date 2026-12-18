import type { Tool } from "@platform/tools";

export type PolicyDecision = "allow" | "ask" | "deny";

export type Policy = (tool: Tool, input: Record<string, unknown>) => PolicyDecision;

/** Reading is allowed automatically. Anything that writes, executes or uses the network asks first. */
export const defaultPolicy: Policy = (tool) => (tool.permission === "read" ? "allow" : "ask");
