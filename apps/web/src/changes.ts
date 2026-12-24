import { readFile } from "node:fs/promises";
import type { CheckpointJournal } from "@platform/storage";
import { resolveInWorkspace } from "@platform/tools";
import { FileError, MAX_EDITABLE_BYTES } from "./files.js";

export interface ChangedFile {
  /** Path relative to the workspace, with forward slashes. */
  path: string;
  status: "created" | "modified";
}

async function readCurrent(workspace: string, relativePath: string): Promise<Buffer | undefined> {
  try {
    return await readFile(await resolveInWorkspace(workspace, relativePath));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/** The files a session changed. Files that are back to how they started are left out. */
export async function listChangedFiles(
  journal: CheckpointJournal,
  sessionId: string,
  workspace: string,
): Promise<ChangedFile[]> {
  const result: ChangedFile[] = [];

  for (const change of await journal.listChanges(sessionId, workspace)) {
    const current = await readCurrent(workspace, change.path);

    if (!change.existed) {
      if (current) result.push({ path: change.path, status: "created" });
      continue;
    }

    const original = await journal.readOriginal(sessionId, workspace, change.path);
    if (current && original && current.equals(original)) continue;
    result.push({ path: change.path, status: "modified" });
  }
  return result;
}

/** The text of a file as it was before the session first changed it. */
export async function readOriginalText(
  journal: CheckpointJournal,
  sessionId: string,
  workspace: string,
  requested: string,
): Promise<{ content: string }> {
  let original: Buffer | undefined;
  try {
    original = await journal.readOriginal(sessionId, workspace, requested);
  } catch (error) {
    throw new FileError(404, error instanceof Error ? error.message : String(error));
  }

  if (original === undefined) {
    throw new FileError(404, "The agent created this file, so there is no earlier version");
  }
  if (original.length > MAX_EDITABLE_BYTES) {
    throw new FileError(413, "The earlier version is too large to show (limit 1 MB)");
  }
  if (original.includes(0)) throw new FileError(415, "Binary files cannot be compared here");
  return { content: original.toString("utf8") };
}
