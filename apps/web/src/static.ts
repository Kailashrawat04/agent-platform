import { readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

export interface StaticFile {
  body: Buffer;
  contentType: string;
}

/** Find the browser-ready (AMD) build of the Monaco editor inside node_modules. */
export async function findMonacoRoot(): Promise<string> {
  const portable = path.join(import.meta.dirname, "monaco");
  if (
    await stat(path.join(portable, "vs", "loader.js")).then(
      (info) => info.isFile(),
      () => false,
    )
  ) {
    return portable;
  }
  const nodeRequire = createRequire(import.meta.url);

  let entry: string;
  try {
    entry = nodeRequire.resolve("monaco-editor");
  } catch {
    throw new Error("The editor files are missing. Run: pnpm install");
  }

  // The entry file sits somewhere inside .../monaco-editor/min/vs. Walk up to the "vs" folder.
  let dir = path.dirname(entry);
  while (path.basename(dir) !== "vs") {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("Unexpected layout of the monaco-editor package");
    dir = parent;
  }

  const root = path.dirname(dir);
  try {
    await stat(path.join(root, "vs", "loader.js"));
  } catch {
    throw new Error("This version of monaco-editor has no browser build (vs/loader.js)");
  }
  return root;
}

/** Read one file from the editor folder. Anything outside it, or of an unknown type, is refused. */
export async function readStaticFile(root: string, requested: string): Promise<StaticFile | undefined> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requested);
  } catch {
    return undefined;
  }
  if (decoded === "" || /[\\\0]/.test(decoded)) return undefined;

  const full = path.resolve(root, "." + path.posix.normalize("/" + decoded));
  const relative = path.relative(root, full);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    return undefined;
  }

  const contentType = CONTENT_TYPES[path.extname(full).toLowerCase()];
  if (!contentType) return undefined;

  try {
    return { body: await readFile(full), contentType };
  } catch {
    return undefined;
  }
}
