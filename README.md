# agent-platform

A coding agent built from scratch in TypeScript: an agent loop, file and shell tools, a permission system, saved sessions and undo. It runs end to end today with a scripted demo model. Real model providers (Anthropic and any OpenAI-compatible API such as OpenRouter) are implemented behind one interface but are not yet tested against a live API.

Work in progress, built step by step.

## How it works

1. You give the agent a task.
2. The agent calls the model with the conversation and the available tools.
3. If the model asks for a tool, a permission check decides: allow, ask you, or deny.
4. The tool runs, its result goes back to the model, and the loop repeats until the model is done.

## Packages

| Package | What it does |
|---|---|
| `packages/protocol` | Commands and events, validated with zod |
| `packages/llm` | Model providers behind one interface, plus a scripted fake for tests |
| `packages/tools` | list, read, search, write and edit files; run commands |
| `packages/agent-core` | The agent loop, permission policy and command allowlist |
| `packages/storage` | Saved sessions and undo checkpoints |
| `apps/cli` | Terminal app with a demo mode |

## Quick start

Requires Node 20+ and pnpm.

```bash
pnpm install
pnpm build
node apps/cli/dist/main.js
```

Demo mode uses a scripted model, so no API key and no AI is involved. The agent lists files, writes a file (you approve it), reads it back and finishes.

```bash
node apps/cli/dist/main.js --sessions            # list saved sessions
node apps/cli/dist/main.js --undo <session-id>   # undo a session's file changes
```

## Safety model

- All file tools are confined to the workspace folder, including through symlinks.
- Reading is automatic. Writing and shell commands ask for approval.
- A small allowlist of safe commands (`git status`, `pnpm test`, ...) runs without asking. Destructive patterns (`rm -rf /`, piping a download into a shell, ...) are blocked.
- Commands run without environment variables that look like secrets.
- Every file the agent changes is backed up first, so a session can be undone. Changes made by shell commands are not tracked.
- This is not a sandbox. Read each approval prompt before you allow a command.

## Tests

```bash
pnpm -r test
```

Tests use real files in temporary folders and a scripted model, so they need no network.

## Roadmap

- Try the real model providers against a live API
- Context management for long sessions
- Subagents and parallel work in git worktrees
- Stronger sandboxing for command execution
- Desktop UI or editor extension
