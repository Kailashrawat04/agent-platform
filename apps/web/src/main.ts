import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { prepareLocations } from "@platform/storage";
import path from "node:path";
import { parseArgs } from "node:util";
import { isProviderName } from "@platform/llm";
import { createWebServer } from "./server.js";

const USAGE = `Usage: node apps/web/dist/main.js [options]

Options:
  --port <n>           port to listen on (default 3210, 0 selects a free port)
  --open               open the local UI in the default browser
  --provider <name>    default provider in the page: demo (default), openrouter, anthropic, compatible
  --shell <mode>       off (default), docker (read-only), ask (host)
  --workspace <path>   folder the agent may read and change (default: ./agent-sandbox)
  --data-dir <path>    where sessions and checkpoints are saved (default: ./.agent-data)
  --help               show this message
`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      port: { type: "string" },
      open: { type: "boolean" },
      provider: { type: "string" },
      shell: { type: "string" },
      workspace: { type: "string" },
      "data-dir": { type: "string" },
      help: { type: "boolean" },
    },
  });

  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  const port = Number(values.port ?? "3210");
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error("--port must be a number between 0 and 65535");
    return 1;
  }

  const shell = values.shell ?? "off";
  if (shell !== "off" && shell !== "ask" && shell !== "docker")
    throw new Error("Use --shell off, docker or ask");
  const providerName = values.provider ?? "demo";
  if (!isProviderName(providerName)) {
    console.error(`Unknown provider: ${providerName}\n`);
    console.error(USAGE);
    return 1;
  }

  const { workspace, dataDir } = await prepareLocations(
    path.resolve(values.workspace ?? "agent-sandbox"),
    path.resolve(values["data-dir"] ?? ".agent-data"),
  );

  const token = randomBytes(24).toString("hex");
  const app = createWebServer({ token, workspace, dataDir, shell, defaultProvider: providerName });

  let actualPort: number;
  try {
    actualPort = await app.start(port);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    console.error(
      code === "EADDRINUSE"
        ? `Port ${port} is already in use. Try: --port ${port + 1}`
        : `Could not start the server: ${String(error)}`,
    );
    return 1;
  }

  console.log(`Workspace: ${workspace}`);
  console.log("");
  console.log("Open this URL in your browser (keep the access token private):");
  const url = `http://127.0.0.1:${actualPort}/?token=${token}`;
  console.log("  " + url);
  if (values.open) {
    const win = process.platform === "win32";
    const program = win ? "rundll32.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    const args = win ? ["url.dll,FileProtocolHandler", url] : [url];
    const browser = spawn(program, args, { stdio: "ignore", windowsHide: true });
    browser.on("error", () => console.warn("Open the URL above in your browser."));
    browser.unref();
  }
  console.log("");
  console.log("Press Ctrl+C to stop.");

  process.once("SIGINT", () => {
    void app.close().finally(() => process.exit(0));
  });
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
