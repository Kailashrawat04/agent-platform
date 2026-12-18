import { spawn } from "node:child_process";
import { z } from "zod";
import { truncateMiddle } from "./text.js";
import { defineTool } from "./types.js";

const MAX_CAPTURE_CHARS = 200_000;
const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)/i;
const isWindows = process.platform === "win32";

/** A copy of the environment without anything that looks like a secret. */
function safeEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (!SECRET_NAME.test(name)) env[name] = value;
  }
  return env;
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (isWindows) {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // The process already exited.
  }
}

interface ExecResult {
  output: string;
  code: number | null;
  timedOut: boolean;
}

function execute(command: string, cwd: string, timeoutMs: number): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      shell: true,
      cwd,
      env: safeEnv(),
      detached: !isWindows,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let output = "";
    let timedOut = false;
    const collect = (chunk: Buffer): void => {
      if (output.length < MAX_CAPTURE_CHARS) output += chunk.toString("utf8");
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);

    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ output, code, timedOut });
    });
  });
}

export const runCommandTool = defineTool({
  name: "run_command",
  description:
    "Run a shell command in the workspace root and return its output. Use it for tests, builds and git. The user must approve each command. Fails if the command exits with a non-zero code or runs too long.",
  permission: "execute",
  schema: z.object({
    command: z.string().min(1).describe("The shell command to run"),
    timeoutSeconds: z.number().int().min(1).max(600).default(60),
  }),
  async run({ command, timeoutSeconds }, ctx) {
    const { output, code, timedOut } = await execute(command, ctx.workspace, timeoutSeconds * 1000);
    const text = truncateMiddle(output.trim());
    if (timedOut) throw new Error(`Command timed out after ${timeoutSeconds} seconds\n${text}`);
    if (code !== 0) throw new Error(`Command exited with code ${code}\n${text}`);
    return text || "(no output)";
  },
});
