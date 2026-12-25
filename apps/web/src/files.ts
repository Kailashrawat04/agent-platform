import { readdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { isPrivateName, PrivatePathError, resolveInWorkspace } from "@platform/tools";

export const MAX_EDITABLE_BYTES = 1_000_000;

const HIDDEN_FOLDERS = new Set([".git", "node_modules"]);

/** An error that carries an HTTP status, so the server can send a clear message to the browser. */
export class FileError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface TreeEntry {
  name: string;
  /** Path relative to the workspace root, always with forward slashes. */
  path: string;
  type: "dir" | "file";
}

function toPosix(value: string): string {
  return value.split(path.sep).join("/");
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

async function resolveOrFail(workspace: string, requested: string): Promise<string> {
  try {
    return await resolveInWorkspace(workspace, requested || ".");
  } catch (error) {
    if (error instanceof PrivatePathError) throw new FileError(403, error.message);
    throw new FileError(400, error instanceof Error ? error.message : String(error));
  }
}

/** Resolve a file path inside the workspace. Git internals are never opened or changed here. */
async function resolveFile(workspace: string, requested: string): Promise<string> {
  if (!requested) throw new FileError(400, "A file path is required");
  const file = await resolveOrFail(workspace, requested);
  const root = await realpath(workspace);
  if (toPosix(path.relative(root, file)).split("/").includes(".git")) {
    throw new FileError(403, "Files inside .git are not available here");
  }
  return file;
}

/** List one folder. Folders come first, then files, each sorted by name. */
export async function listDirectory(workspace: string, requested: string): Promise<TreeEntry[]> {
  const root = await realpath(workspace);
  const dir = await resolveOrFail(workspace, requested);

  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (errorCode(error) === "ENOENT") throw new FileError(404, "Folder not found");
    if (errorCode(error) === "ENOTDIR") throw new FileError(400, "That path is not a folder");
    throw error;
  }

  const result: TreeEntry[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink() || isPrivateName(entry.name)) continue;
    const entryPath = toPosix(path.relative(root, path.join(dir, entry.name)));
    if (entry.isDirectory()) {
      if (!HIDDEN_FOLDERS.has(entry.name)) result.push({ name: entry.name, path: entryPath, type: "dir" });
    } else if (entry.isFile()) {
      result.push({ name: entry.name, path: entryPath, type: "file" });
    }
  }

  return result.sort((a, b) =>
    a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1,
  );
}

export async function readTextFile(
  workspace: string,
  requested: string,
): Promise<{ content: string; size: number }> {
  const file = await resolveFile(workspace, requested);

  let info;
  try {
    info = await stat(file);
  } catch (error) {
    if (errorCode(error) === "ENOENT") throw new FileError(404, "File not found");
    throw error;
  }
  if (!info.isFile()) throw new FileError(400, "That path is not a file");
  if (info.size > MAX_EDITABLE_BYTES) throw new FileError(413, "This file is too large to open (limit 1 MB)");

  const buffer = await readFile(file);
  if (buffer.includes(0) || !Buffer.from(buffer.toString()).equals(buffer))
    throw new FileError(415, "Binary files cannot be opened here");
  return { content: buffer.toString("utf8"), size: info.size };
}

export async function saveTextFile(
  workspace: string,
  requested: string,
  content: string,
  expected?: string | null,
): Promise<{ size: number }> {
  const size = Buffer.byteLength(content, "utf8");
  if (size > MAX_EDITABLE_BYTES) throw new FileError(413, "This file is too large to save (limit 1 MB)");

  const file = await resolveFile(workspace, requested);
  try {
    if ((await stat(file)).isDirectory()) throw new FileError(400, "That path is a folder");
  } catch (error) {
    if (error instanceof FileError) throw error;
    if (errorCode(error) !== "ENOENT") throw error;
  }

  try {
    if (typeof expected === "string") {
      const current = await readTextFile(workspace, requested);
      if (current.content !== expected)
        throw new FileError(409, "File changed on disk. Reopen it before saving.");
    }
    await writeFile(file, content, { encoding: "utf8", flag: expected === null ? "wx" : "w" });
  } catch (error) {
    if (errorCode(error) === "EEXIST") throw new FileError(409, "File already exists");
    if (errorCode(error) === "ENOENT") throw new FileError(400, "The folder for this file does not exist");
    throw error;
  }
  return { size };
}
