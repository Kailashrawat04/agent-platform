import type { Tool } from "@platform/tools";
import { classifyCommand } from "./commands.js";

export type PolicyDecision = "allow" | "ask" | "deny";

export type Policy = (tool: Tool, input: Record<string, unknown>) => PolicyDecision;

/**
 * Reading is allowed automatically. Shell commands are judged one by one.
 * Anything else that writes, executes or uses the network asks first.
 */
export const defaultPolicy: Policy = (tool, input) => {
  if (tool.name === "run_command" && typeof input.command === "string") {
    return classifyCommand(input.command);
  }
  return tool.permission === "read" ? "allow" : "ask";
};
