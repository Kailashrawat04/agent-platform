import { FakeProvider } from "./fake.js";
import type { CompletionRequest, CompletionResponse } from "./types.js";

const usage = { inputTokens: 0, outputTokens: 0 };

function step(text: string, id: string, name: string, input: Record<string, unknown>): CompletionResponse {
  return {
    content: [
      { type: "text", text },
      { type: "tool_use", id, name, input },
    ],
    stopReason: "tool_use",
    usage,
  };
}

class DemoProvider extends FakeProvider {
  override async complete(request: CompletionRequest): Promise<CompletionResponse> {
    const next = await super.complete(request);
    const content = request.messages.at(-1)?.content;
    if (Array.isArray(content)) {
      const failed = content.find((block) => block.type === "tool_result" && block.isError);
      if (failed?.type === "tool_result") {
        return {
          content: [{ type: "text", text: `Demo stopped. ${failed.content}` }],
          stopReason: "end_turn",
          usage,
        };
      }
    }
    return next;
  }
}

/** A scripted model used for demos and offline development. It ignores the task it is given. */
export function createDemoProvider(fileName: string = `demo-${Date.now()}.txt`): FakeProvider {
  return new DemoProvider([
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
