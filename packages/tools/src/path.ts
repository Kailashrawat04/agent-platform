import { realpath } from "node:fs/promises";
import path from "node:path";

/**
 * Resolve the closest existing ancestor of a path (following symlinks),
 * then re-attach the parts that do not exist yet.
 */
async function realpathAllowMissing(target: string): Promise<string> {
  let current = target;
  const missing: string[] = [];
  for (;;) {
    try {
      const real = await realpath(current);
      return path.join(real, ...missing);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      missing.unshift(path.basename(current));
      current = parent;
    }
  }
}

/** Resolve a user or model supplied path and refuse anything outside the workspace. */
export async function resolveInWorkspace(workspace: string, requested: string): Promise<string> {
  const root = await realpath(workspace);
  const resolved = await realpathAllowMissing(path.resolve(root, requested));
  const relative = path.relative(root, resolved);
  const escapes =
    relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative);
  if (escapes) {
    throw new Error(`Path is outside the workspace: ${requested}`);
  }
  return resolved;
}
