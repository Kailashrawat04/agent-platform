import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { z } from "zod";
import { truncateMiddle } from "./text.js";
import { defineTool } from "./types.js";

const MAX_CAPTURE_CHARS = 200_000;
const SAFE_NAME =
  /^(PATH|HOME|USER|USERPROFILE|TMP|TEMP|TMPDIR|LANG|LC_ALL|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|APPDATA|LOCALAPPDATA)$/i;
const isWindows = process.platform === "win32";

/** Pass only the basic environment used to find executables and temporary files. */
function safeEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (SAFE_NAME.test(name)) env[name] = value;
  }
  return env;
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (isWindows) {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on(
      "error",
      () => undefined,
    );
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

/** No shell on the host. The approved string is a single argument to sh inside the container. */
export function containerArgs(name: string, cwd: string, command: string): string[] {
  if (/[,"\r\n]/.test(cwd))
    throw new Error("Docker workspace paths cannot contain commas, quotes or newlines");
  return [
    "run",
    "--name",
    name,
    "--pull=never",
    "--rm",
    "--network=none",
    "--read-only",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--user=1000:1000",
    "--memory=512m",
    "--cpus=1",
    "--pids-limit=128",
    "--tmpfs",
    "/tmp:rw,nosuid,nodev,size=64m",
    "--env",
    "HOME=/tmp",
    "--mount",
    `type=bind,source=${cwd},target=/workspace,readonly`,
    "--workdir",
    "/workspace",
    "node:22-alpine",
    "sh",
    "-c",
    command,
  ];
}

function execute(
  command: string,
  cwd: string,
  timeoutMs: number,
  signal?: AbortSignal,
  isolated = false,
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const name = "agent-" + randomUUID();
    const args = isolated ? containerArgs(name, cwd, command) : [];
    const child = spawn(isolated ? "docker" : command, args, {
      shell: !isolated,
      cwd: isolated ? undefined : cwd,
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

    const cancel = () => {
      killTree(child.pid);
      if (isolated) {
        spawn("docker", ["rm", "--force", name], {
          stdio: "ignore",
          env: safeEnv(),
          windowsHide: true,
          timeout: 10_000,
        }).on("error", () => undefined);
      }
    };
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      cancel();
    }, timeoutMs);

    child.on("error", (error) => {
      signal?.removeEventListener("abort", cancel);
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", cancel);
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
    const { output, code, timedOut } = await execute(
      command,
      ctx.workspace,
      timeoutSeconds * 1000,
      ctx.signal,
      ctx.isolated,
    );
    ctx.signal?.throwIfAborted();
    const text = truncateMiddle(output.trim());
    if (timedOut) throw new Error(`Command timed out after ${timeoutSeconds} seconds\n${text}`);
    if (code !== 0) throw new Error(`Command exited with code ${code}\n${text}`);
    return text || "(no output)";
  },
});
