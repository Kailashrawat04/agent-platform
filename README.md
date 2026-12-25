# Agent Platform

A local coding assistant built in TypeScript. Inspect a project in the Monaco editor, give a model a task, review proposed writes and compare its changes with the original files. The web app, terminal and VS Code extension share the same agent loop.

## Start the portable download

Use Node.js 22.13 or newer. Node 24 is a good choice. Extract the entire ZIP first.

- **Windows** — Double-click `Start-Agent.cmd`. Keep the terminal open. If your browser stays closed, open the full URL printed in the terminal.
- **Any operating system** — From the extracted folder run `node dist/portable/web.mjs --port 0 --open`.
- **Try it** — Select **Run the demo**. Review the proposed file contents and select **Allow**. Click the changed file to review the diff. Use **Undo all** to remove the sample file.
- **Stop** — Press Ctrl+C in the terminal. Sessions and checkpoints remain on disk.

The demo is a fixed script. It does not send data to an AI service or follow custom instructions. For a real coding task, configure a model below, then select it in the agent panel.

The ZIP includes prebuilt files under `dist/portable`. A Git checkout only includes source. The launcher uses the portable files first, so rebuild them with `pnpm bundle` after editing source or use `pnpm start` to run a normal build.

## Build from Git

Use Node 22.13+ and pnpm 11.25.0. Run these commands from the repository root. If pnpm is already installed at the pinned version, skip the first command.

```sh
npm install -g pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm build
pnpm start --open
```

The server binds to 127.0.0.1 on port 3210 by default. Use `--port 0` for a free port. Keep the token URL private. It grants access to the workspace while the process is running. Use `--workspace` to choose a trusted project. The default folder is `./agent-sandbox`.

```powershell
pnpm start --workspace "D:\Projects\my-app" --open
```

For the portable download, substitute `node dist/portable/web.mjs` for `pnpm start`, `node dist/portable/cli.mjs` for `pnpm cli`, `node dist/portable/check.mjs` for `pnpm smoke` and `node dist/portable/parallel.mjs` for `pnpm parallel`.

## Model setup

Choose a model that supports function calls. Set the environment variables in the same terminal **before** starting the app. Restart the process after changing them. Keep credentials out of source files, prompts and the project folder.

| Provider | Configuration |
| --- | --- |
| `demo` | No configuration. Creates one sample text file if approved. |
| `openrouter` | `OPENROUTER_API_KEY` and `AGENT_MODEL` set to a model ID on your account. |
| `anthropic` | `ANTHROPIC_API_KEY`. Set `AGENT_MODEL` to a Claude model available on your account to override the built-in default. |
| `compatible` | `AGENT_MODEL`, `OPENAI_API_KEY` and optionally `OPENAI_BASE_URL`. The default base is `https://api.openai.com/v1`. A local loopback server can omit the key. |

Only use an endpoint you trust. The compatible adapter appends `/chat/completions` to the base URL and sends the configured key to that server. Clear any unrelated key when switching endpoints. Hosted model requests can incur charges. The agent sends your task, recent conversation and tool outputs to your selected provider.

### Example with an existing local model server

In PowerShell, replace the model ID and port with the ones your server uses. The example assumes an existing OpenAI-compatible service on port 11434. The project does not install a model. The smoke check makes one request with a synthetic ping tool and no project files.

```powershell
$env:OPENAI_BASE_URL = "http://127.0.0.1:11434/v1"
$env:AGENT_MODEL = "your-installed-model-id"
Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
node dist/portable/check.mjs compatible
node dist/portable/web.mjs --provider compatible --workspace "D:\Projects\my-app" --open
```

### Example with OpenRouter

For a source build, use PowerShell to supply your account's model ID and read the key without displaying it on screen.

```powershell
$env:AGENT_MODEL = "your-provider/model-id"
$env:OPENROUTER_API_KEY = [System.Net.NetworkCredential]::new("", (Read-Host "API key" -AsSecureString)).Password
pnpm smoke openrouter
pnpm start --provider openrouter --open
```

## Editor and history

- Use the explorer to open a file. **+** creates a new UTF-8 text file in an existing folder. Files up to 1 MB can be edited. Save with Ctrl+S or Cmd+S.
- Ctrl+I focuses the task box. Ctrl+Enter runs the task. Save pending edits before running the agent.
- Review the full proposed input before choosing **Allow** or **Deny**. **Stop** cancels the run. Review already completed edits separately.
- Reopen a run under **Sessions**. A follow-up on a completed model run uses the same provider and creates a separate checkpoint. **New** starts without prior context. Each run has its own change list.
- History retains the last 12 task and final-answer pairs for follow-ups. A 96,000-character message budget trims older tool exchanges in pairs. Actual token usage depends on the model. Recheck files after a revert or a long conversation.
- The editor checks the version read from disk before saving. If another program changed a file, copy your pending edits before closing and reopening that tab.

## Terminal

```sh
pnpm cli
pnpm cli --provider compatible --workspace ./my-project "Explain how this project starts"
pnpm cli --sessions
pnpm cli --workspace ./my-project --resume SESSION_ID "Add a test for that behavior"
pnpm cli --workspace ./my-project --undo SESSION_ID
```

The CLI defaults to 20 model calls per task. Override with `--max-steps`. Keep the same workspace and `--data-dir` when resuming or undoing. Session files from older builds without workspace metadata remain listed by the CLI. Their history is unavailable in the web app.

## Command permissions

| Option | What happens |
| --- | --- |
| `--shell off` | Default for the apps. File tools are available and shell calls are denied. |
| `--shell docker` | Prompts for each command. Uses a local Linux container with a read-only workspace, networking disabled and a writable temporary folder. |
| `--shell ask` | Prompts before running commands on your computer with your user permissions. Use only in a trusted project. |

Docker mode requires a running Docker engine with Linux containers. Run `docker pull node:22-alpine` once. Then use `pnpm start --workspace ./my-project --shell docker`. The runner uses the local image only. The container user must have permission to read the project. Commands that need a writable checkout, Git, pnpm or extra dependencies may fail in this minimal image. A Docker failure never falls back to the host shell.

**Review before approving.** The file tools skip common private names such as `.env`, `.git`, `.npmrc`, `.agent-data` and key files. These filters cannot identify every secret. Commands can read files hidden from the file tools, including the entire mounted workspace in Docker mode. Approved host commands can access other folders and the network. Command output may be returned to the provider. Keep sensitive files and sockets out of the workspace.

By default `.agent-data` stores unencrypted local transcripts, tool output and backups. Keep it private and out of Git. For another location, choose a directory outside the workspace. Only agent file writes and edits have checkpoints. Shell changes and manual saves have no automatic rollback. Undo checks for later edits before restoring files. A conflict stops the restore. Review the diff and reconcile it manually. Older checkpoints may lack this check. Keep independent backups and avoid simultaneous writers.

## Parallel Git worktrees

Give two to four independent tasks to the CLI. Use a repository root with at least one commit and a writable parent folder.

```sh
pnpm parallel --workspace ./my-project --provider compatible "Review parsing" "Add parser tests"
```

Each worker starts at the same committed HEAD in its own detached sibling worktree. Uncommitted changes and installed dependencies are excluded. File approvals are queued one at a time and shell execution is disabled. There is no automatic commit, push or merge.

Review paths printed by the CLI with `git worktree list`, `git -C PATH status` and `git -C PATH diff`. Inspect new untracked files separately. To retain changes, create a branch in the chosen worktree and commit the files you reviewed. When finished, use `git worktree remove PATH` on a clean worktree from the original repository.

## VS Code

1. In the Extensions panel, open the **…** menu and choose **Install from VSIX**.
2. Select `dist/portable/Agent-Platform.vsix` from the ZIP or `apps/vscode/dist/Agent-Platform.vsix` after building from source.
3. Open a trusted local project. Node.js must be on PATH. For hosted AI, start VS Code with the provider variables already set.
4. Open the Command Palette and choose **Agent Platform: Run Task**. Review prompts in the integrated terminal. **List Sessions**, **Continue Session** and **Undo Session** use the same project’s `.agent-data` directory.

The extension bundles the CLI. Add `.agent-data/` to your project's ignore rules before committing files.

## Development

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Build and launch the browser editor |
| `pnpm test` | Compile in dependency order and run offline tests, including loopback HTTP fixtures and temporary Git worktrees |
| `pnpm typecheck` | Build shared declarations, then check the TypeScript packages and extension scripts |
| `pnpm bundle` | Build the portable web server, CLI, parallel runner, connectivity check, VSIX and local Monaco assets |
| `pnpm smoke anthropic` | Check a configured provider with one live ping request |

The automated suite uses local provider fixtures. Live API access, Docker execution and installation in the VS Code desktop host require their respective environments. The GitHub Actions workflow defines Linux and Windows checks.

## Source layout

| Path | Responsibility |
| --- | --- |
| `apps/web` | Loopback HTTP server, event stream, Monaco editor, history and diffs |
| `apps/cli` | Terminal tasks, approvals and parallel Git worktrees |
| `apps/vscode` | Editor commands and VSIX packaging |
| `packages/agent-core` | Agent loop, context budget, tool schemas and policies |
| `packages/llm` | Provider adapters, demo and smoke checks |
| `packages/protocol` | Shared commands and validated events |
| `packages/storage` | Session logs, follow-up context and undo checkpoints |
| `packages/tools` | File, search and command tools |
