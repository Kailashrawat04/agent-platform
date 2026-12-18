import type { Event } from "@platform/protocol";

const MAX_PREVIEW = 200;

function preview(text: string, max: number = MAX_PREVIEW): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}

/** Turn an agent event into one line of terminal output. Returns undefined for events shown elsewhere. */
export function formatEvent(event: Event): string | undefined {
  switch (event.type) {
    case "session.started":
      return "[session] started";
    case "agent.message":
      return `[agent] ${event.text}`;
    case "tool.requested":
      return `[tool] ${event.name} ${preview(JSON.stringify(event.input))}`;
    case "approval.requested":
      return undefined;
    case "tool.completed":
      return `[result] ${event.isError ? "error" : "ok"}: ${preview(event.output)}`;
    case "session.completed":
      return "[session] completed";
    case "session.failed":
      return `[session] failed: ${event.error}`;
  }
}
