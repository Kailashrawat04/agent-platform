import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Event } from "@platform/protocol";
import { assertSafeId } from "./ids.js";

export interface SessionSummary {
  sessionId: string;
  startedAt: number;
  eventCount: number;
  status: "completed" | "failed" | "running";
}

function statusOf(last: Event): SessionSummary["status"] {
  if (last.type === "session.completed") return "completed";
  if (last.type === "session.failed") return "failed";
  return "running";
}

export class SessionStore {
  private pending: Promise<void> = Promise.resolve();

  constructor(private readonly root: string) {}

  private sessionDir(sessionId: string): string {
    assertSafeId(sessionId);
    return path.join(this.root, "sessions", sessionId);
  }

  /** Append one event to its session file. Writes happen in the order append is called. */
  append(event: Event): Promise<void> {
    const write = this.pending.then(async () => {
      const dir = this.sessionDir(event.sessionId);
      await mkdir(dir, { recursive: true });
      await appendFile(path.join(dir, "events.jsonl"), `${JSON.stringify(event)}\n`, "utf8");
    });
    this.pending = write.catch(() => undefined);
    return write;
  }

  /** Wait until every event appended so far has been written. */
  flush(): Promise<void> {
    return this.pending;
  }

  async readEvents(sessionId: string): Promise<Event[]> {
    const text = await readFile(path.join(this.sessionDir(sessionId), "events.jsonl"), "utf8");
    return text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => Event.parse(JSON.parse(line)));
  }

  /** Saved sessions, newest first. Unreadable sessions are skipped. */
  async listSessions(): Promise<SessionSummary[]> {
    let ids: string[];
    try {
      ids = await readdir(path.join(this.root, "sessions"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }

    const summaries: SessionSummary[] = [];
    for (const sessionId of ids) {
      try {
        const events = await this.readEvents(sessionId);
        const first = events[0];
        const last = events.at(-1);
        if (!first || !last) continue;
        summaries.push({
          sessionId,
          startedAt: first.timestamp,
          eventCount: events.length,
          status: statusOf(last),
        });
      } catch {
        // Skip sessions whose files are missing or corrupt.
      }
    }
    return summaries.sort((a, b) => b.startedAt - a.startedAt);
  }
}
