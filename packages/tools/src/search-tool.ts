import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { isPrivateName, resolveInWorkspace } from "./path.js";
import { defineTool } from "./types.js";

const SKIP_DIRS = new Set([".git", "node_modules", "dist"]);
const MAX_FILE_BYTES = 1_000_000;
const MAX_LINE_CHARS = 300;

async function* walk(dir: string): AsyncGenerator<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink() || isPrivateName(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(full);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}

async function* single(file: string): AsyncGenerator<string> {
  yield file;
}

function compilePattern(pattern: string, ignoreCase: boolean): RegExp {
  try {
    return new RegExp(pattern, ignoreCase ? "i" : "");
  } catch {
    throw new Error(`Invalid regular expression: ${pattern}`);
  }
}

export const searchCodeTool = defineTool({
  name: "search_code",
  description:
    "Search file contents in the workspace with a regular expression. Returns matching lines as 'path:line: text'. Skips .git, node_modules, dist and binary files.",
  permission: "read",
  schema: z.object({
    pattern: z.string().min(1).describe("Regular expression to look for"),
    path: z.string().default(".").describe("File or directory to search, relative to the workspace root"),
    ignoreCase: z.boolean().default(true),
    maxResults: z.number().int().min(1).max(500).default(100),
  }),
  async run({ pattern, path: start, ignoreCase, maxResults }, ctx) {
    const regex = compilePattern(pattern, ignoreCase);
    const root = await resolveInWorkspace(ctx.workspace, ".");
    const target = await resolveInWorkspace(ctx.workspace, start);
    const info = await stat(target);
    const files = info.isDirectory() ? walk(target) : single(target);

    const matches: string[] = [];
    let truncated = false;

    for await (const file of files) {
      ctx.signal?.throwIfAborted();
      const metadata = await stat(file);
      if (metadata.nlink > 1 || metadata.size > MAX_FILE_BYTES) continue;
      const text = await readFile(file, "utf8");
      if (text.includes("\u0000")) continue;

      const relative = path.relative(root, file).split(path.sep).join("/");
      const lines = text.split(/\r?\n/);
      for (let index = 0; index < lines.length; index++) {
        const line = lines[index] ?? "";
        if (!regex.test(line)) continue;
        if (matches.length >= maxResults) {
          truncated = true;
          break;
        }
        matches.push(`${relative}:${index + 1}: ${line.trim().slice(0, MAX_LINE_CHARS)}`);
      }
      if (truncated) break;
    }

    if (matches.length === 0) return "No matches found";
    const note = truncated ? `\n...[stopped at ${maxResults} matches; narrow the pattern or path]` : "";
    return matches.join("\n") + note;
  },
});
