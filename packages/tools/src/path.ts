import { lstat, realpath } from "node:fs/promises";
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
      const node = await lstat(current).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== "ENOENT") throw err;
        return undefined;
      });
      if (node?.isSymbolicLink()) throw new Error("Refusing a dangling symbolic link");
      const parent = path.dirname(current);
      if (parent === current) throw error;
      missing.unshift(path.basename(current));
      current = parent;
    }
  }
}

export function isPrivateName(name: string): boolean {
  return /^(?:\.git|\.agent-data|\.ssh|\.npmrc|\.netrc|\.env(?:\..*)?|.*\.(?:pem|key|p12))$/i.test(name);
}

export class PrivatePathError extends Error {}

/** Resolve a user or model supplied path and refuse anything outside the workspace. */
export async function resolveInWorkspace(workspace: string, requested: string): Promise<string> {
  const root = await realpath(workspace);
  const resolved = await realpathAllowMissing(path.resolve(root, requested));
  const relative = path.relative(root, resolved);
  const escapes = relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative);
  if (escapes) {
    throw new Error(`Path is outside the workspace: ${requested}`);
  }
  if (relative.split(path.sep).some(isPrivateName)) throw new PrivatePathError("This path is private");
  const info = await lstat(resolved).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
  if (info && !info.isDirectory() && (!info.isFile() || info.nlink > 1)) {
    throw new Error("Only regular files without hard links are supported");
  }
  return resolved;
}
