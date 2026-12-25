import { createHash } from "node:crypto";
import { appendFile, copyFile, mkdir, readFile, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { resolveInWorkspace } from "@platform/tools";
import { z } from "zod";
import { assertSafeId } from "./ids.js";

const JournalEntry = z.object({
  path: z.string(),
  existed: z.boolean(),
  expected: z.string().optional(),
  backup: z.string().regex(/^\d+$/).optional(),
});
type JournalEntry = z.infer<typeof JournalEntry>;

export interface SessionChange {
  /** Path relative to the workspace, with forward slashes. */
  path: string;
  /** False when the session created the file. */
  existed: boolean;
}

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
  async recordFile(sessionId: string, absolutePath: string, nextContent?: string): Promise<void> {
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
    if (nextContent !== undefined) entry.expected = createHash("sha256").update(nextContent).digest("hex");
    await appendFile(path.join(dir, "journal.jsonl"), `${JSON.stringify(entry)}\n`, "utf8");
  }

  /** Prepare all restores first, so a conflict in one file blocks the whole undo. */
  private async plan(sessionId: string, workspace: string, only?: string) {
    const entries = await this.readJournal(sessionId);
    const files = new Map<string, { first: JournalEntry; last: JournalEntry }>();
    for (const entry of entries) {
      const target = await resolveInWorkspace(workspace, entry.path);
      if (path.resolve(entry.path) !== target) throw new Error("Checkpoint path changed");
      if (only && only !== target) continue;
      files.set(target, { first: files.get(target)?.first ?? entry, last: entry });
    }
    if (only && !files.size) throw new Error("That file was not changed in this session");
    const restores: Array<() => Promise<void>> = [];
    for (const [target, { first, last }] of files) {
      const backup = first.backup && path.join(this.sessionDir(sessionId), "files", first.backup);
      if (first.existed && !backup) throw new Error("Missing file backup");
      const original = backup ? await readFile(backup) : undefined;
      const current = await readFile(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
        return undefined;
      });
      if (original ? current?.equals(original) : !current) continue;
      if (
        last.expected &&
        (!current || createHash("sha256").update(current).digest("hex") !== last.expected)
      ) {
        throw new Error(
          `Cannot restore ${path.basename(target)} because it changed after the agent wrote it.`,
        );
      }
      restores.push(async () => {
        if (!backup) return rm(target, { force: true });
        await mkdir(path.dirname(target), { recursive: true });
        await copyFile(backup, target);
      });
    }
    return { restores, paths: [...files.keys()] };
  }

  async undoSession(sessionId: string, workspace: string): Promise<string[]> {
    const { restores, paths } = await this.plan(sessionId, workspace);
    for (const restore of restores) await restore();
    await rm(this.sessionDir(sessionId), { recursive: true, force: true });
    return paths;
  }

  /** Every file the session touched, and whether it existed before the session's first change. */
  async listChanges(sessionId: string, workspace: string): Promise<SessionChange[]> {
    const root = await realpath(workspace);
    const changes = new Map<string, SessionChange>();

    for (const entry of await this.readJournal(sessionId)) {
      let target: string;
      try {
        target = await resolveInWorkspace(workspace, entry.path);
      } catch {
        continue;
      }
      const relative = path.relative(root, target).split(path.sep).join("/");
      if (!changes.has(relative)) changes.set(relative, { path: relative, existed: entry.existed });
    }
    return [...changes.values()];
  }

  /** The file as it was before the session first changed it, or undefined if the session created it. */
  async readOriginal(
    sessionId: string,
    workspace: string,
    relativePath: string,
  ): Promise<Buffer | undefined> {
    const target = await resolveInWorkspace(workspace, relativePath);

    for (const entry of await this.readJournal(sessionId)) {
      let entryTarget: string;
      try {
        entryTarget = await resolveInWorkspace(workspace, entry.path);
      } catch {
        continue;
      }
      if (entryTarget !== target) continue;
      if (!entry.existed || !entry.backup) return undefined;
      return readFile(path.join(this.sessionDir(sessionId), "files", entry.backup));
    }
    throw new Error("That file was not changed in this session");
  }

  /** Put one file back as it was before the session first changed it. */
  async revertFile(sessionId: string, workspace: string, relativePath: string): Promise<void> {
    const target = await resolveInWorkspace(workspace, relativePath);
    const { restores } = await this.plan(sessionId, workspace, target);
    for (const restore of restores) await restore();
  }
}
