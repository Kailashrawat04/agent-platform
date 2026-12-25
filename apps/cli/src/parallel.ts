import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { createProvider, isProviderName } from "@platform/llm";
import { parallelTasks } from "./worktrees.js";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      workspace: { type: "string" },
      "data-dir": { type: "string" },
      provider: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log('Usage: pnpm parallel --workspace <repo> [--provider demo] "first task" "second task"');
    return;
  }
  const providerName = values.provider ?? "demo";
  if (!isProviderName(providerName)) throw new Error("Unknown provider");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  rl.on("SIGINT", () => controller.abort());
  try {
    const results = await parallelTasks(positionals, {
      workspace: path.resolve(values.workspace ?? "."),
      dataDir: path.resolve(values["data-dir"] ?? ".agent-data"),
      providerName,
      create: () => createProvider(providerName),
      signal: controller.signal,
      log: (line) => console.log(line),
      approve: async (workspace, request) => {
        console.log("\n" + workspace, request.name, JSON.stringify(request.input, null, 2));
        const answer = await rl
          .question("Allow this change? [y/N] ", { signal: controller.signal })
          .catch(() => "");
        return answer.trim().toLowerCase() === "y";
      },
    });
    for (const result of results) {
      console.log(result.error ?? "Completed", result.workspace, result.sessionId);
      if (result.error) process.exitCode = 1;
    }
    console.log("Review each worktree before committing. Nothing was merged.");
  } finally {
    rl.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
