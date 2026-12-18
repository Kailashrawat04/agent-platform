import { mkdir } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { runAgent } from "@platform/agent-core";
import type { ApprovalRequest } from "@platform/agent-core";
import type { LLMProvider } from "@platform/llm";
import { createProvider, isProviderName } from "./provider.js";
import { formatEvent } from "./render.js";

const USAGE = `Usage: node apps/cli/dist/main.js [options] "<task>"

Options:
  --provider <name>    demo (default), openrouter, or anthropic
  --workspace <path>   folder the agent may read and change (default: ./agent-sandbox)
  --max-steps <n>      stop after n model calls (default: 20)
  --help               show this message
`;

const MAX_INPUT_PREVIEW = 1000;

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      provider: { type: "string" },
      workspace: { type: "string" },
      "max-steps": { type: "string" },
      help: { type: "boolean" },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const providerName = values.provider ?? "demo";
  if (!isProviderName(providerName)) {
    console.error(`Unknown provider: ${providerName}\n`);
    console.error(USAGE);
    return 1;
  }

  const maxSteps = Number.parseInt(values["max-steps"] ?? "20", 10);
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

  const workspace = path.resolve(values.workspace ?? "agent-sandbox");
  await mkdir(workspace, { recursive: true });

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
    console.log(
      shown.length > MAX_INPUT_PREVIEW ? `${shown.slice(0, MAX_INPUT_PREVIEW)}\n...[truncated]` : shown,
    );
    try {
      const answer = await rl.question("Allow? [y/N] ", { signal: controller.signal });
      return answer.trim().toLowerCase() === "y";
    } catch {
      return false;
    }
  };

  try {
    const result = await runAgent(task, {
      provider,
      workspace,
      maxIterations: maxSteps,
      requestApproval,
      signal: controller.signal,
      onEvent: (event) => {
        const line = formatEvent(event);
        if (line) console.log(line);
      },
    });
    console.log(`\nStopped: ${result.stopped} after ${result.iterations} model call(s).`);
    return result.stopped === "completed" ? 0 : 1;
  } catch (error) {
    console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    rl.close();
  }
}

process.exitCode = await main();
