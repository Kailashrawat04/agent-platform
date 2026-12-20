export type CommandDecision = "allow" | "ask" | "deny";

const ALLOWED_EXACT = new Set([
  "git --version",
  "git status",
  "git status --short",
  "git status -s",
  "git diff",
  "git diff --stat",
  "git diff --staged",
  "git diff --cached",
  "git branch",
  "git log --oneline",
  "pnpm test",
  "pnpm build",
  "pnpm typecheck",
  "npm test",
  "node -v",
  "node --version",
  "pnpm -v",
  "pnpm --version",
]);

const ALLOWED_PATTERNS = [
  /^git log --oneline -\d{1,3}$/,
  /^pnpm --filter [@A-Za-z0-9/_-]+ (test|build|typecheck)$/,
];

const PIPE_TO_SHELL = /\b(curl|wget)\b[^\n]*\|\s*(sudo\s+)?(ba|z|da)?sh\b/i;
const PIPE_TO_IEX = /\|\s*(iex|invoke-expression)\b/i;
const FORK_BOMB = /:\s*\(\s*\)\s*\{/;

const DANGEROUS_TARGETS = new Set([
  "/",
  "/*",
  "~",
  "~/",
  "~/*",
  "$home",
  "$home/*",
  "*",
  ".",
  "./*",
  "..",
  "../*",
  "\\",
  "%userprofile%",
  "$env:userprofile",
]);
const DRIVE_ROOT = /^[a-z]:[\\/]?\*?$/i;
const WINDOWS_FLAG = /^\/[a-z]$/i;

function isDangerousTarget(token: string): boolean {
  const cleaned = token.replace(/^["']|["']$/g, "").toLowerCase();
  return DANGEROUS_TARGETS.has(cleaned) || DRIVE_ROOT.test(cleaned);
}

/** Split a command line on ; && || | & and newlines, so every part is checked on its own. */
function segmentsOf(command: string): string[][] {
  return command
    .split(/&&|\|\||[;&|\n]/)
    .map((part) => part.trim().split(/\s+/).filter(Boolean))
    .filter((tokens) => tokens.length > 0);
}

function isDeniedSegment(tokens: string[]): boolean {
  const rest = [...tokens];
  if (rest[0]?.toLowerCase() === "sudo") rest.shift();
  const head = rest[0]?.toLowerCase();
  if (!head) return false;
  const args = rest.slice(1);

  switch (head) {
    case "rm": {
      const recursive = args.some((arg) => /^-[a-z]*r[a-z]*$/i.test(arg) || arg === "--recursive");
      return recursive && args.some((arg) => !arg.startsWith("-") && isDangerousTarget(arg));
    }
    case "rd":
    case "rmdir":
    case "del":
    case "erase": {
      const recursive = args.some((arg) => arg.toLowerCase() === "/s");
      return recursive && args.some((arg) => !WINDOWS_FLAG.test(arg) && isDangerousTarget(arg));
    }
    case "remove-item":
    case "ri": {
      const recursive = args.some((arg) => /^-recurse$/i.test(arg));
      return recursive && args.some((arg) => !arg.startsWith("-") && isDangerousTarget(arg));
    }
    case "format":
    case "shutdown":
    case "reboot":
    case "halt":
    case "poweroff":
    case "diskpart":
      return true;
    case "dd":
      return args.some((arg) => arg.startsWith("of=/dev/"));
    default:
      return head.startsWith("mkfs");
  }
}

/** Decide whether a shell command runs automatically, needs approval, or is blocked. */
export function classifyCommand(command: string): CommandDecision {
  const normalized = command.trim().replace(/\s+/g, " ");
  if (!normalized) return "ask";

  if (PIPE_TO_SHELL.test(command) || PIPE_TO_IEX.test(command) || FORK_BOMB.test(command)) {
    return "deny";
  }
  if (segmentsOf(command).some(isDeniedSegment)) return "deny";

  if (/[\r\n]/.test(command)) return "ask";
  if (ALLOWED_EXACT.has(normalized) || ALLOWED_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return "allow";
  }
  return "ask";
}
