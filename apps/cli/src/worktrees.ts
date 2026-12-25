import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, realpath } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { runAgent, type ApprovalRequest } from "@platform/agent-core";
import type { LLMProvider, ProviderName } from "@platform/llm";
import { CheckpointJournal, SessionStore } from "@platform/storage";
import { formatEvent } from "./render.js";

const execute = promisify(execFile);

export interface ParallelOptions {
  workspace: string;
  dataDir: string;
  providerName: ProviderName;
  create: () => LLMProvider;
  approve: (workspace: string, request: ApprovalRequest) => Promise<boolean>;
  log: (line: string) => void;
  signal?: AbortSignal;
}

/** Each worker starts from the same commit. Only the user can integrate its changes. */
export async function parallelTasks(tasks: string[], options: ParallelOptions) {
  if (tasks.length < 2 || tasks.length > 4 || tasks.some((t) => !t.trim())) {
    throw new Error("Supply two to four nonempty tasks as separate quoted arguments.");
  }
  const cwd = await realpath(options.workspace);
  const git = async (...args: string[]) =>
    (
      await execute(
        "git",
        ["-c", "core.hooksPath=" + (process.platform === "win32" ? "NUL" : "/dev/null"), ...args],
        {
          cwd,
          windowsHide: true,
        },
      )
    ).stdout.trim();
  const root = await realpath(await git("rev-parse", "--show-toplevel"));
  if (root !== cwd) throw new Error("Choose the repository root as --workspace.");
  const commit = await git("rev-parse", "--verify", "HEAD");
  const providers = tasks.map(() => options.create());
  const folder = await mkdtemp(path.join(path.dirname(root), "agent-worktrees-"));
  const store = new SessionStore(options.dataDir);
  const journal = new CheckpointJournal(options.dataDir);
  let queue = Promise.resolve();
  const approve = (workspace: string, request: ApprovalRequest) => {
    const answer = queue.then(() => (options.signal?.aborted ? false : options.approve(workspace, request)));
    queue = answer.then(
      () => undefined,
      () => undefined,
    );
    return answer;
  };
  options.log(`Snapshot ${commit.slice(0, 10)}. Uncommitted changes are excluded. Results stay in ${folder}`);
  // Serialize Git metadata updates, then run the independent tasks concurrently.
  const workspaces: string[] = [];
  for (const [i] of tasks.entries()) {
    options.signal?.throwIfAborted();
    const workspace = path.join(folder, String(i + 1));
    await git("worktree", "add", "--detach", workspace, commit);
    workspaces.push(workspace);
  }

  return Promise.all(
    tasks.map(async (task, i) => {
      const sessionId = randomUUID();
      const workspace = workspaces[i]!;
      const prefix = "[" + (i + 1) + "] ";
      const writes: Promise<void>[] = [];
      let error: string | undefined;
      try {
        const result = await runAgent(task, {
          workspace,
          sessionId,
          provider: providers[i]!,
          providerName: options.providerName,
          shell: "off",
          signal: options.signal,
          requestApproval: (request) => approve(workspace, request),
          onBeforeWrite: (file, next) => journal.recordFile(sessionId, file, next),
          onEvent: (event) => {
            writes.push(
              store.append(event).catch(() => {
                error = "Session storage failed";
              }),
            );
            const line = formatEvent(event);
            if (line) options.log(prefix + line);
          },
        });
        if (result.stopped !== "completed") error = result.stopped;
      } catch (reason) {
        error = reason instanceof Error ? reason.message : String(reason);
      }
      await Promise.all(writes);
      return { sessionId, workspace, error };
    }),
  );
}
