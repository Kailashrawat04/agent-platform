import path from "node:path";
import { mkdir, realpath } from "node:fs/promises";

/** Keep session logs and backups outside model-readable paths. */
export async function prepareLocations(workspace: string, dataDir: string) {
  await mkdir(workspace, { recursive: true });
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const [root, data] = await Promise.all([realpath(workspace), realpath(dataDir)]);
  const relative = path.relative(root, data);
  const outside = relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative);
  if (!outside && relative.split(path.sep)[0] !== ".agent-data") {
    throw new Error("Choose a --data-dir outside the workspace or inside its .agent-data folder.");
  }
  return { workspace: root, dataDir: data };
}
