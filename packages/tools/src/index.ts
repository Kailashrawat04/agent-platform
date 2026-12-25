import { editFileTool, listFilesTool, readFileTool, writeFileTool } from "./fs-tools.js";
import { runCommandTool } from "./command-tool.js";
import { searchCodeTool } from "./search-tool.js";
import type { Tool, ToolContext, ToolResult } from "./types.js";

export * from "./types.js";
export { resolveInWorkspace, isPrivateName, PrivatePathError } from "./path.js";

export const tools: Tool[] = [
  listFilesTool,
  readFileTool,
  searchCodeTool,
  writeFileTool,
  editFileTool,
  runCommandTool,
];

export function getTool(name: string): Tool | undefined {
  return tools.find((tool) => tool.name === name);
}

/** Validate input, run a tool, and turn any failure into a result the model can read. */
export async function runTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolResult> {
  const tool = getTool(name);
  if (!tool) return { output: `Unknown tool: ${name}`, isError: true };

  const parsed = tool.schema.safeParse(rawInput);
  if (!parsed.success) {
    return { output: `Invalid input for ${name}: ${parsed.error.message}`, isError: true };
  }

  try {
    return { output: await tool.run(parsed.data, ctx), isError: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { output: `Error: ${message}`, isError: true };
  }
}
