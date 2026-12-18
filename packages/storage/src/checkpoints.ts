import { appendFile, copyFile, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { resolveInWorkspace } from "@platform/tools";
import { z } from "zod";
import { assertSafeId } from "./ids.js";

const JournalEntry = z.object({
  path: z.string(),
  existed: z.boolean(),
  backup: z.string().regex(/^\d+$/).optional(),
});
type JournalEntry = z.infer<typeof JournalEntry>;

/** Remembers what files looked like before the agent changed them, so a session can be undone. */
export class CheckpointJournal {
  constructor(private readonly root: string) {}

  private sessionDir(sessionId: string): string {
    assertSafeId(sessionId);
    return path.join(this.root, "checkpoints", sessionId);
  }

  private async readJournal(sessionId: string): Promise<JournalEntry[]> {
    let text: string;
    try {
      text = await readFile(path.join(this.sessionDir(sessionId), "journal.jsonl"), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    return text
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JournalEntry.parse(JSON.parse(line)));
  }

  /** Save the current state of a file. Call this just before the file is created or changed. */
  async recordFile(sessionId: string, absolutePath: string): Promise<void> {
    const dir = this.sessionDir(sessionId);
    const filesDir = path.join(dir, "files");
    await mkdir(filesDir, { recursive: true });

    const backup = String((await this.readJournal(sessionId)).length + 1).padStart(4, "0");
    let entry: JournalEntry;
    try {
      await copyFile(absolutePath, path.join(filesDir, backup));
      entry = { path: absolutePath, existed: true, backup };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      entry = { path: absolutePath, existed: false };
    }
    await appendFile(path.join(dir, "journal.jsonl"), `${JSON.stringify(entry)}\n`, "utf8");
  }

  /** Put every recorded file back as it was, newest change first. Returns the files touched. */
  async undoSession(sessionId: string, workspace: string): Promise<string[]> {
    const dir = this.sessionDir(sessionId);
    const entries = await this.readJournal(sessionId);
    const restored = new Set<string>();

    for (const entry of [...entries].reverse()) {
      const target = await resolveInWorkspace(workspace, entry.path);
      if (entry.existed && entry.backup) {
        await mkdir(path.dirname(target), { recursive: true });
        await copyFile(path.join(dir, "files", entry.backup), target);
      } else {
        await rm(target, { force: true });
      }
      restored.add(target);
    }

    await rm(dir, { recursive: true, force: true });
    return [...restored];
  }
}
