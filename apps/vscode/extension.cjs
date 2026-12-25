// ProcessExecution keeps task text and paths out of shell parsing.
const path = require("node:path");

function activate(context) {
  const vscode = require("vscode");
  const { window, workspace } = vscode;
  async function start(action) {
    if (!workspace.isTrusted) return window.showWarningMessage("Open a trusted folder first.");
    const folders = workspace.workspaceFolders || [];
    if (!folders.length) return window.showErrorMessage("Open a project folder first.");
    const folder = folders.length === 1 ? folders[0] : await window.showWorkspaceFolderPick();
    if (!folder) return;
    const root = folder.uri.fsPath;
    const args = [
      context.asAbsolutePath("dist/cli.mjs"),
      "--workspace",
      root,
      "--data-dir",
      path.join(root, ".agent-data"),
    ];
    if (action === "list") args.push("--sessions");
    if (action === "resume" || action === "undo") {
      const id = await window.showInputBox({
        prompt: "Session ID from Agent Platform: List Sessions",
        validateInput: (value) => (/^[\w-]{1,100}$/.test(value) ? undefined : "Enter a session ID"),
      });
      if (!id) return;
      if (action === "undo") {
        const ok = await window.showWarningMessage(
          "Restore the files changed by this session?",
          { modal: true },
          "Restore",
        );
        if (ok !== "Restore") return;
      }
      args.push("--" + action, id);
    }
    if (action === "run") {
      const provider = await window.showQuickPick(["demo", "compatible", "openrouter", "anthropic"], {
        placeHolder: "Choose a provider. Demo creates a sample file.",
      });
      if (!provider) return;
      args.push("--provider", provider);
    }
    if (action === "resume" || (action === "run" && args.at(-1) !== "demo")) {
      const task = await window.showInputBox({ prompt: "What should the agent do?" });
      if (!task?.trim()) return;
      args.push("--", task.trim());
    }
    const execution = new vscode.ProcessExecution("node", args, { cwd: root });
    const task = new vscode.Task(
      { type: "agentPlatform", action },
      folder,
      "Agent " + action,
      "Agent Platform",
      execution,
    );
    task.presentationOptions = { focus: true, reveal: vscode.TaskRevealKind.Always };
    return vscode.tasks.executeTask(task);
  }

  for (const action of ["run", "list", "resume", "undo"]) {
    context.subscriptions.push(
      vscode.commands.registerCommand("agentPlatform." + action, () =>
        start(action).catch((error) => window.showErrorMessage(error.message)),
      ),
    );
  }
}
module.exports = { activate };
