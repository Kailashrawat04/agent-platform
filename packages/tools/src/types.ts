import type { ZodTypeAny, z } from "zod";

export type PermissionClass = "read" | "write" | "execute" | "network";

export interface ToolContext {
  workspace: string;
  signal?: AbortSignal;
  isolated?: boolean;
  /** Called with the absolute path just before a tool creates or changes a file. */
  onBeforeWrite?: (absolutePath: string, nextContent: string) => Promise<void>;
}

export interface ToolResult {
  output: string;
  isError: boolean;
}

export interface Tool<S extends ZodTypeAny = ZodTypeAny> {
  name: string;
  description: string;
  permission: PermissionClass;
  schema: S;
  run(input: z.infer<S>, ctx: ToolContext): Promise<string>;
}

export function defineTool<S extends ZodTypeAny>(tool: Tool<S>): Tool<S> {
  return tool;
}
