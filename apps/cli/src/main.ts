import { randomUUID } from "node:crypto";

import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { runAgent } from "@platform/agent-core";
import type { ApprovalRequest } from "@platform/agent-core";
import type { LLMProvider } from "@platform/llm";
import { CheckpointJournal, prepareLocations, SessionStore } from "@platform/storage";
import { createProvider, isProviderName } from "./provider.js";
import { formatEvent } from "./render.js";

const USAGE = `Usage: node apps/cli/dist/main.js [options] "<task>"

Options:
  --provider <name>     demo (default), openrouter, anthropic, compatible
  --shell <mode>        off (default), docker (read-only), ask (host)
  --workspace <path>    folder the agent may read and change (default: ./agent-sandbox)
  --data-dir <path>     where sessions and checkpoints are saved (default: ./.agent-data)
  --max-steps <n>       stop after n model calls (default: 20)
  --sessions            list saved sessions
  --resume <id>         continue a completed session in this workspace
  --undo <session-id>   undo the file changes a session made
  --help                show this message
`;

async function listSessions(store: SessionStore): Promise<number> {
  const sessions = await store.listSessions();
  if (sessions.length === 0) {
    console.log("No saved sessions.");
    return 0;
  }
  for (const session of sessions) {
    const when = new Date(session.startedAt).toLocaleString();
    console.log(
      `${session.sessionId}  ${when}  ${session.status}  (${session.provider ?? "legacy"})  ${JSON.stringify(session.task?.slice(0, 90) ?? "")}`,
    );
  }
  return 0;
}

async function undoSession(
  journal: CheckpointJournal,
  sessionId: string,
  workspace: string,
): Promise<number> {
  const restored = await journal.undoSession(sessionId, workspace);
  if (restored.length === 0) {
    console.log("Nothing to undo for that session.");
    return 0;
  }
  console.log(`Restored ${restored.length} file(s):`);
  for (const file of restored) console.log(`  ${file}`);
  return 0;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      provider: { type: "string" },
      shell: { type: "string" },
      workspace: { type: "string" },
      "data-dir": { type: "string" },
      "max-steps": { type: "string" },
      sessions: { type: "boolean" },
      resume: { type: "string" },
      undo: { type: "string" },
      help: { type: "boolean" },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const location = path.resolve(values["data-dir"] ?? ".agent-data");
  if (values.sessions) return listSessions(new SessionStore(location));
  const { workspace, dataDir } = await prepareLocations(
    path.resolve(values.workspace ?? "agent-sandbox"),
    location,
  );
  const store = new SessionStore(dataDir);
  const journal = new CheckpointJournal(dataDir);

  if (values.undo !== undefined) return undoSession(journal, values.undo, workspace);

  const shell = values.shell ?? "off";
  if (shell !== "off" && shell !== "ask" && shell !== "docker")
    throw new Error("Use --shell off, docker or ask");
  const previous = values.resume ? await store.scopedEvents(values.resume, workspace) : [];
  const first = previous[0];
  const providerName =
    values.provider ?? (first?.type === "session.started" ? first.provider : undefined) ?? "demo";
  if (!isProviderName(providerName)) {
    console.error(`Unknown provider: ${providerName}\n`);
    console.error(USAGE);
    return 1;
  }

  const history = values.resume ? await store.history(values.resume, workspace, providerName) : [];
  const maxSteps = Number(values["max-steps"] ?? "20");
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    console.error("--max-steps must be a positive whole number");
    return 1;
  }

  const task = positionals.join(" ").trim() || (providerName === "demo" ? "demo" : "");
  if (!task) {
    console.error("Please give the agent a task.\n");
    console.error(USAGE);
    return 1;
  }

  let provider: LLMProvider;
  try {
    provider = createProvider(providerName);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }

  console.log(`Workspace: ${workspace}`);
  if (providerName === "demo") {
    console.log("Demo mode: the model is scripted, no AI is used.");
  }
  console.log("");

  const controller = new AbortController();
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  rl.on("SIGINT", () => {
    controller.abort();
    rl.close();
  });

  const requestApproval = async (request: ApprovalRequest): Promise<boolean> => {
    console.log(`\nApproval needed: ${request.reason}`);
    const shown = JSON.stringify(request.input, null, 2);
    console.log(shown);
    try {
      const answer = await rl.question("Allow? [y/N] ", { signal: controller.signal });
      return answer.trim().toLowerCase() === "y";
    } catch {
      return false;
    }
  };

  const sessionId = randomUUID();
  let changedFiles = 0;
  let storageWarned = false;

  try {
    const result = await runAgent(task, {
      provider,
      providerName,
      history,
      parentId: values.resume,
      shell,
      workspace,
      sessionId,
      maxIterations: maxSteps,
      requestApproval,
      signal: controller.signal,
      onBeforeWrite: (file, next) => {
        changedFiles += 1;
        return journal.recordFile(sessionId, file, next);
      },
      onEvent: (event) => {
        const line = formatEvent(event);
        if (line) console.log(line);
        store.append(event).catch((error: unknown) => {
          if (storageWarned) return;
          storageWarned = true;
          console.error(`Warning: could not save the session: ${String(error)}`);
        });
      },
    });
    await store.flush();
    console.log(`\nStopped: ${result.stopped} after ${result.iterations} model call(s).`);
    console.log(`Session: ${sessionId}`);
    if (changedFiles > 0) {
      console.log(
        `Undo its file changes with: node "${process.argv[1]}" --undo ${sessionId} --workspace "${workspace}" --data-dir "${dataDir}"`,
      );
    }
    return result.stopped === "completed" ? 0 : 1;
  } catch (error) {
    await store.flush();
    console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
    console.error(`Session: ${sessionId}`);
    return 1;
  } finally {
    rl.close();
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
