import { lstat, mkdir, stat, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveInWorkspace, isPrivateName } from "./path.js";
import { truncate } from "./text.js";
import { defineTool } from "./types.js";

const IGNORED_DIRS = new Set([".git", "node_modules"]);
const MAX_LIST_ENTRIES = 500;

async function readText(file: string): Promise<string> {
  const info = await stat(file);
  if (!info.isFile() || info.size > 2_000_000) throw new Error("Expected a text file up to 2 MB");
  const data = await readFile(file);
  if (data.includes(0) || !Buffer.from(data.toString()).equals(data)) throw new Error("Expected UTF-8 text");
  return data.toString();
}

export const listFilesTool = defineTool({
  name: "list_files",
  description:
    "List files and folders in a directory inside the workspace. Folders end with '/'. Skips .git and node_modules.",
  permission: "read",
  schema: z.object({
    path: z.string().default(".").describe("Directory path relative to the workspace root"),
  }),
  async run({ path: dir }, ctx) {
    const target = await resolveInWorkspace(ctx.workspace, dir);
    const entries = await readdir(target, { withFileTypes: true });
    const lines = entries
      .filter(
        (entry) => !isPrivateName(entry.name) && !entry.isSymbolicLink() && !IGNORED_DIRS.has(entry.name),
      )
      .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
      .sort();
    if (lines.length === 0) return "(empty directory)";
    const shown = lines.slice(0, MAX_LIST_ENTRIES);
    const extra = lines.length - shown.length;
    return shown.join("\n") + (extra > 0 ? `\n...[${extra} more entries not shown]` : "");
  },
});

export const readFileTool = defineTool({
  name: "read_file",
  description:
    "Read a text file inside the workspace. Large files are truncated; use startLine and endLine (1-based, inclusive) to read a section.",
  permission: "read",
  schema: z.object({
    path: z.string().describe("File path relative to the workspace root"),
    startLine: z.number().int().min(1).optional(),
    endLine: z.number().int().min(1).optional(),
  }),
  async run({ path: file, startLine, endLine }, ctx) {
    const target = await resolveInWorkspace(ctx.workspace, file);
    const text = await readText(target);
    if (startLine === undefined && endLine === undefined) return truncate(text);
    const lines = text.split(/\r?\n/);
    const start = startLine ?? 1;
    const end = endLine ?? lines.length;
    return truncate(lines.slice(start - 1, end).join("\n"));
  },
});

export const writeFileTool = defineTool({
  name: "write_file",
  description:
    "Create a new file with the given content. Fails if the file already exists; use edit_file to change an existing file.",
  permission: "write",
  schema: z.object({
    path: z.string().describe("File path relative to the workspace root"),
    content: z.string(),
  }),
  async run({ path: file, content }, ctx) {
    const target = await resolveInWorkspace(ctx.workspace, file);
    const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return undefined;
    });
    if (existing) throw new Error(`File already exists: ${file}. Use edit_file to change it.`);
    await ctx.onBeforeWrite?.(target, content);
    ctx.signal?.throwIfAborted();
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await writeFile(target, content, { encoding: "utf8", flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        throw new Error(`File already exists: ${file}. Use edit_file to change it.`);
      }
      throw error;
    }
    return `Created ${file} (${content.length} characters)`;
  },
});

export const editFileTool = defineTool({
  name: "edit_file",
  description:
    "Edit an existing file by replacing oldString with newString. oldString must match the file exactly and appear exactly once; include surrounding lines to make it unique.",
  permission: "write",
  schema: z.object({
    path: z.string().describe("File path relative to the workspace root"),
    oldString: z.string().min(1),
    newString: z.string(),
  }),
  async run({ path: file, oldString, newString }, ctx) {
    const target = await resolveInWorkspace(ctx.workspace, file);
    const raw = await readText(target);

    // Match on LF text so CRLF files (common on Windows) still edit correctly.
    const usesCrlf = raw.includes("\r\n");
    const text = usesCrlf ? raw.replace(/\r\n/g, "\n") : raw;
    const oldText = oldString.replace(/\r\n/g, "\n");
    const newText = newString.replace(/\r\n/g, "\n");

    const first = text.indexOf(oldText);
    if (first === -1) {
      throw new Error(`oldString was not found in ${file}. Read the file again and copy the text exactly.`);
    }
    if (text.indexOf(oldText, first + 1) !== -1) {
      throw new Error(
        `oldString matches more than once in ${file}. Include more surrounding lines so it matches exactly once.`,
      );
    }

    const updated = text.slice(0, first) + newText + text.slice(first + oldText.length);
    const next = usesCrlf ? updated.replace(/\n/g, "\r\n") : updated;
    await ctx.onBeforeWrite?.(target, next);
    ctx.signal?.throwIfAborted();
    if ((await readText(target)) !== raw) throw new Error("File changed during the edit. Read it again.");
    await writeFile(target, next, "utf8");
    return `Edited ${file}`;
  },
});
