import type { Message } from "@platform/llm";

export interface Turn {
  task: string;
  reply: string;
}

/**
 * A run starts with a task followed by whole assistant/tool-result pairs.
 * Keep a contiguous suffix of those pairs so neither API sees orphaned calls.
 * Earlier turns contain only the task and final answer, never old tool output.
 */
export function modelContext(history: readonly Turn[], run: readonly Message[], limit = 96_000): Message[] {
  const task = run[0];
  if (!task || typeof task.content !== "string") throw new Error("A task is required");
  let remaining = limit - JSON.stringify([task]).length;
  if (remaining < 0) throw new Error("Task exceeds the context budget");
  const recent: Message[] = [];
  let dropped = 0;
  for (let i = run.length - 2; i >= 1; i -= 2) {
    const pair = run.slice(i, i + 2);
    const cost = JSON.stringify(pair).length;
    if (cost > remaining) {
      if (!recent.length) {
        // Replace the latest exchange in full if even that pair cannot fit.
        // Keep the result ids, but omit large arguments and outputs.
        const brief = pair.map(
          (msg): Message => ({
            role: msg.role,
            content:
              typeof msg.content === "string"
                ? "[omitted]"
                : msg.content.map((block) => {
                    if (block.type === "tool_use") return { ...block, input: {} };
                    if (block.type === "tool_result")
                      return { ...block, content: "[Large result omitted. Request a smaller section.]" };
                    return { ...block, text: "[omitted]" };
                  }),
          }),
        );
        if (JSON.stringify(brief).length > remaining) throw new Error("Tool calls exceed the context budget");
        recent.push(...brief);
        remaining -= JSON.stringify(brief).length;
        dropped = i - 1;
      } else dropped = i + 1;
      break;
    }
    remaining -= cost;
    recent.unshift(...pair);
  }
  const note = "\n\n[Older tool exchanges omitted. Recheck files as needed.]";
  const head = dropped && remaining > note.length + 2 ? { ...task, content: task.content + note } : task;
  if (head !== task) remaining -= note.length + 2;
  const prior: Message[] = [];
  for (const turn of [...history].reverse()) {
    const pair: Message[] = [
      { role: "user", content: turn.task },
      { role: "assistant", content: turn.reply },
    ];
    const cost = JSON.stringify(pair).length;
    if (cost > remaining) break;
    remaining -= cost;
    prior.unshift(...pair);
  }
  return [...prior, head, ...recent];
}
