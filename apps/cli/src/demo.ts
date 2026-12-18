import { FakeProvider } from "@platform/llm";
import type { CompletionResponse } from "@platform/llm";

const usage = { inputTokens: 0, outputTokens: 0 };

function step(
  text: string,
  id: string,
  name: string,
  input: Record<string, unknown>,
): CompletionResponse {
  return {
    content: [
      { type: "text", text },
      { type: "tool_use", id, name, input },
    ],
    stopReason: "tool_use",
    usage,
  };
}

/** A scripted model used for demos and offline development. It ignores the task it is given. */
export function createDemoProvider(fileName: string = `demo-${Date.now()}.txt`): FakeProvider {
  return new FakeProvider([
    step("First I will look at what is in the workspace.", "demo-1", "list_files", {}),
    step(`Now I will create ${fileName}.`, "demo-2", "write_file", {
      path: fileName,
      content: "Hello from the demo agent!\n",
    }),
    step(`Let me read ${fileName} back to check it.`, "demo-3", "read_file", { path: fileName }),
    {
      content: [{ type: "text", text: `Done. I created ${fileName} and confirmed its contents.` }],
      stopReason: "end_turn",
      usage,
    },
  ]);
}
