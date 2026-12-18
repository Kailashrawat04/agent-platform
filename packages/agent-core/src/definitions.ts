import type { ToolDefinition } from "@platform/llm";
import type { Tool } from "@platform/tools";
import { zodToJsonSchema } from "zod-to-json-schema";

/** Convert a tool's zod schema into the JSON Schema definition the model sees. */
export function toToolDefinition(tool: Tool): ToolDefinition {
  const schema = {
    ...(zodToJsonSchema(tool.schema, {
      target: "jsonSchema7",
      $refStrategy: "none",
    }) as unknown as Record<string, unknown>),
  };
  delete schema.$schema;
  return { name: tool.name, description: tool.description, inputSchema: schema };
}
