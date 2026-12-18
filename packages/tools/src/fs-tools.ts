import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { resolveInWorkspace } from "./path.js";
import { truncate } from "./text.js";
import { defineTool } from "./types.js";

const IGNORED_DIRS = new Set([".git", "node_modules"]);
const MAX_LIST_ENTRIES = 500;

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
      .filter((entry) => !IGNORED_DIRS.has(entry.name))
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
    const text = await readFile(target, "utf8");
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
    await ctx.onBeforeWrite?.(target);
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
    const raw = await readFile(target, "utf8");

    // Match on LF text so CRLF files (common on Windows) still edit correctly.
    const usesCrlf = raw.includes("\r\n");
    const text = usesCrlf ? raw.replace(/\r\n/g, "\n") : raw;
    const oldText = oldString.replace(/\r\n/g, "\n");
    const newText = newString.replace(/\r\n/g, "\n");

    const first = text.indexOf(oldText);
    if (first === -1) {
      throw new Error(
        `oldString was not found in ${file}. Read the file again and copy the text exactly.`,
      );
    }
    if (text.indexOf(oldText, first + 1) !== -1) {
      throw new Error(
        `oldString matches more than once in ${file}. Include more surrounding lines so it matches exactly once.`,
      );
    }

    const updated = text.slice(0, first) + newText + text.slice(first + oldText.length);
    await ctx.onBeforeWrite?.(target);
    await writeFile(target, usesCrlf ? updated.replace(/\n/g, "\r\n") : updated, "utf8");
    return `Edited ${file}`;
  },
});
