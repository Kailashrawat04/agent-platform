import { STYLES } from "./styles.js";

const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent platform</title>
<style>${STYLES}</style>
</head>
<body>
<div id="app" data-view="center">
  <header id="top">
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path fill="#a699ff" d="M2 25 14 4h5l12 21h-7L16.5 12 9 25z"/><path fill="#6ce0b3" d="m12 26 4.5-8 4.5 8z"/></svg>
    <h1>Agent platform</h1>
    <span class="sep">/</span>
    <span id="workspace"></span>
    <span class="grow"></span>
    <span id="shell"></span><span id="live">Ready</span>
    <button type="button" class="ghost" id="theme" aria-label="Toggle color theme" title="Toggle color theme">☼</button>
  </header>
  <nav id="mobile"><button data-view="files">Files</button><button data-view="center">Editor</button><button data-view="agent">Agent</button></nav>
  <aside id="files" aria-label="Files">
    <div class="panel-head"><span>Explorer</span><div>
      <button id="new-file" class="ghost" title="New file" aria-label="New file">＋</button>
      <button id="refresh" class="ghost" title="Refresh files" aria-label="Refresh files">↻</button>
    </div></div>
    <div id="tree" role="tree"></div>
    <div class="panel-head history-title"><span>Sessions</span><button class="ghost" id="refresh-sessions" aria-label="Refresh sessions">↻</button></div>
    <div id="history"></div>
  </aside>
  <main id="center">
    <div id="editor-bar"><div id="tabs" role="tablist" aria-label="Open files"></div>
      <button id="save" class="ghost" type="button" disabled>Save</button></div>
    <div id="editor-wrap">
      <div id="editor"></div>
      <div id="empty">
        <div class="welcome">
          <svg width="174" height="126" viewBox="0 0 174 126" fill="none" aria-hidden="true">
            <defs><linearGradient id="surface" x2="0.8" y2="1"><stop stop-color="#b7aaff"/><stop offset="1" stop-color="#6755da"/></linearGradient></defs>
            <g stroke="currentColor" opacity=".25" stroke-dasharray="3 4"><path d="M4 53l122 68M48 121l122-68M4 90l135-75M35 15l135 75"/></g>
            <path d="m29 83 58 32 58-32-58-32z" fill="#382f75" stroke="#8779f0"/>
            <path d="m29 66 58 32 58-32-58-32z" fill="#4c3da2" stroke="#ac9cff"/>
            <path d="m29 48 58 32 58-32-58-32z" fill="url(#surface)" stroke="#c9bcff"/>
            <path d="m79 36-16 1 2 9m30 14 16-1-2-9M72 54l30-12" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M141 13v18m-9-9h18M20 34v10m-5-5h10" stroke="#5ed5ad" stroke-width="2.5" stroke-linecap="round"/>
          </svg>
          <h2>Workspace</h2><p id="empty-text">Loading the editor…</p>
          <div id="actions" hidden>
            <button id="create" type="button"><span>＋</span>Create a file</button>
            <button id="demo" type="button"><span>▷</span>Run the demo</button>
            <button id="ask" type="button"><span>↗︎</span>Ask the agent <kbd>Ctrl I</kbd></button>
          </div>
        </div>
      </div>
      <div id="diff" hidden>
        <div id="diff-head">
          <span id="diff-title"></span><span class="grow"></span>
          <button id="diff-revert" type="button">Revert this file</button>
          <button id="diff-close" class="ghost" type="button">Close</button>
        </div>
        <div id="diff-editor"></div>
      </div>
    </div>
  </main>
  <aside id="agent" aria-label="Agent">
    <div class="panel-head"><span>✦ &nbsp; Coding agent</span><button type="button" id="new-chat" class="ghost">＋ New</button></div>
    <section id="log" aria-live="polite"></section>
    <section id="approval" hidden role="alertdialog" aria-labelledby="approval-reason">
      <p id="approval-reason"></p>
      <pre id="approval-detail"></pre>
      <div class="controls">
        <button id="allow" class="primary" type="button">Allow</button>
        <button id="deny" type="button">Deny</button>
      </div>
    </section>
    <section id="changes" hidden aria-label="Files changed by the agent">
      <div id="changes-head"><span id="changes-title"></span><button id="undo" type="button" class="ghost" hidden>Undo all</button></div>
      <div id="changes-list"></div>
      <p class="hint">Only file tool changes are tracked.</p>
    </section>
    <form id="compose">
      <p class="hint" id="hint"></p>
      <div class="input-box">
        <textarea id="task" rows="3" maxlength="4000" aria-label="Task for the agent" placeholder="Describe a task…"></textarea>
        <div class="controls">
          <select id="provider" aria-label="Model provider"></select>
          <span class="grow"></span>
          <button id="run" class="primary" type="submit" title="Ctrl + Enter">Run ↑</button>
          <button id="cancel" type="button" hidden>Stop</button>
        </div>
      </div>
    </form>
  </aside>
  <footer id="status">
    <span id="status-left" role="status"></span>
    <span id="status-right">Ctrl S &nbsp; Save &nbsp;&nbsp;&nbsp; Ctrl Enter &nbsp; Run</span>
  </footer>
</div>

<script>
const token = new URLSearchParams(location.search).get("token") || "";
const MONACO_BASE = "/s/" + token + "/monaco";
const $ = (id) => document.getElementById(id);
const log = $("log");


let monaco = null;
let editor = null;
let source = null;
let sessionId = null;
let toolCalls = {};
let pendingRequest = null;
let running = false;

const expanded = new Set();
const open = new Map();
let tabOrder = [];
let activePath = null;
let diffEditor = null;
let diffModels = null;
let diffPath = null;

function headers() {
  return { "Content-Type": "application/json", "x-agent-token": token };
}

async function request(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || "Request failed: " + res.status);
    error.status = res.status;
    throw error;
  }
  return data;
}

function getJson(path) {
  return request(path, { headers: headers() });
}

function api(path, body) {
  return request(path, { method: "POST", headers: headers(), body: JSON.stringify(body || {}) });
}

function preview(text, max) {
  const flat = String(text).replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max) + "..." : flat;
}

/* ---------- status bar ---------- */

function setStatus(text, isError) {
  const left = $("status-left");
  left.textContent = text;
  left.className = isError ? "error" : "";
}

function isDirty(entry) {
  return entry.model.getAlternativeVersionId() !== entry.savedVersion;
}

function refreshStatus() {
  $("save").disabled = !activePath || running || Boolean(diffPath);
  if (running) {
    setStatus("The agent is working. The editor is read-only until it finishes.", false);
    return;
  }
  const entry = activePath ? open.get(activePath) : null;
  if (!entry) {
    setStatus("No file open", false);
    return;
  }
  setStatus(activePath + (isDirty(entry) ? " (unsaved changes)" : ""), false);
}

/* ---------- explorer ---------- */

function highlightTree() {
  for (const row of document.querySelectorAll("#tree .item")) {
    row.classList.toggle("active", row.dataset.path === activePath);
  }
}

async function loadDir(dirPath, container, depth) {
  const data = await getJson("/api/tree?path=" + encodeURIComponent(dirPath));
  container.textContent = "";

  if (data.entries.length === 0 && depth === 0) {
    const note = document.createElement("div");
    note.className = "note";
    note.textContent = "No files yet. Use + to create one.";
    container.append(note);
    return;
  }

  for (const entry of data.entries) {
    const row = document.createElement("div");
    row.className = "item " + entry.type;
    row.dataset.path = entry.path;
    row.style.paddingLeft = 8 + depth * 14 + "px";
    row.tabIndex = 0;
    row.setAttribute("role", "treeitem");

    const arrow = document.createElement("span");
    arrow.className = "arrow";
    if (entry.type === "file") arrow.textContent = "◇";
    const name = document.createElement("span");
    name.textContent = entry.name;
    row.append(arrow, name);

    if (entry.type === "dir") {
      const children = document.createElement("div");
      const isOpen = expanded.has(entry.path);
      arrow.textContent = isOpen ? "\u25BE" : "\u25B8";
      children.hidden = !isOpen;
      const toggle = async () => {
        if (expanded.has(entry.path)) {
          expanded.delete(entry.path);
          children.hidden = true;
          arrow.textContent = "\u25B8";
          return;
        }
        expanded.add(entry.path);
        arrow.textContent = "\u25BE";
        children.hidden = false;
        try {
          await loadDir(entry.path, children, depth + 1);
        } catch (error) {
          setStatus(error.message, true);
        }
      };
      row.addEventListener("click", toggle);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        }
      });
      container.append(row, children);
      if (isOpen) await loadDir(entry.path, children, depth + 1);
    } else {
      row.addEventListener("click", () => openFile(entry.path));
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openFile(entry.path);
        }
      });
      container.append(row);
    }
  }
  highlightTree();
}

/* ---------- editor and tabs ---------- */

function renderTabs() {
  const bar = $("tabs");
  bar.textContent = "";
  for (const p of tabOrder) {
    const entry = open.get(p);
    const tab = document.createElement("div");
    tab.className = "tab" + (p === activePath ? " active" : "");
    tab.title = p;
    tab.tabIndex = 0;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", p === activePath ? "true" : "false");

    const label = document.createElement("span");
    label.textContent = p.split("/").pop();
    tab.append(label);
    if (entry && isDirty(entry)) {
      const dot = document.createElement("span");
      dot.className = "dirty";
      dot.textContent = "\u25CF";
      tab.append(dot);
    }

    const close = document.createElement("button");
    close.type = "button";
    close.className = "close";
    close.textContent = "\u00D7";
    close.setAttribute("aria-label", "Close " + p);
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      closeTab(p, false);
    });
    tab.append(close);

    tab.addEventListener("click", () => activate(p));
    tab.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate(p);
      }
    });
    bar.append(tab);
  }
}

function showEditorOrHint() {
  $("empty").hidden = Boolean(activePath);
  $("actions").hidden = false;
  if (!activePath) $("empty-text").textContent = "Open a file from the explorer or start here.";
}

function activate(p) {
  view("center");
  if (diffPath) closeDiff();
  const previous = activePath ? open.get(activePath) : null;
  if (previous && editor) previous.viewState = editor.saveViewState();
  activePath = p;
  const entry = open.get(p);
  editor.setModel(entry.model);
  if (entry.viewState) editor.restoreViewState(entry.viewState);
  editor.focus();
  renderTabs();
  highlightTree();
  showEditorOrHint();
  refreshStatus();
}

async function openFile(p) {
  if (!editor) {
    setStatus("The editor is still loading.", true);
    return;
  }
  if (open.has(p)) {
    activate(p);
    return;
  }
  setStatus("Opening " + p + "...", false);
  try {
    const data = await getJson("/api/file?path=" + encodeURIComponent(p));
    if (open.has(p)) { activate(p); return; }
    const uri = monaco.Uri.from({ scheme: "workspace", path: "/" + p });
    const model = monaco.editor.createModel(data.content, undefined, uri);
    open.set(p, { disk: data.content, model: model, savedVersion: model.getAlternativeVersionId(), viewState: null });
    model.onDidChangeContent(() => {
      renderTabs();
      refreshStatus();
    });
    tabOrder.push(p);
    activate(p);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function closeTab(p, force) {
  const entry = open.get(p);
  if (!entry) return;
  if (!force && isDirty(entry) && !confirm("Discard unsaved changes to " + p + "?")) return;
  const index = tabOrder.indexOf(p);
  tabOrder.splice(index, 1);
  open.delete(p);
  if (activePath === p) {
    const next = tabOrder[Math.min(index, tabOrder.length - 1)];
    activePath = null;
    if (next) {
      activate(next);
    } else {
      editor.setModel(null);
      renderTabs();
      highlightTree();
      showEditorOrHint();
      refreshStatus();
    }
  } else {
    renderTabs();
  }
  entry.model.dispose();
}

async function saveActive() {
  const entry = activePath ? open.get(activePath) : null;
  if (!entry) return;
  if (running) {
    setStatus("Wait for the agent to finish before saving.", true);
    return;
  }
  if (diffPath) return;
  const p = activePath;
  const content = entry.model.getValue();
  const versionAtSave = entry.model.getAlternativeVersionId();
  try {
    await api("/api/save", { path: p, content, expected: entry.disk });
    entry.disk = content;
    entry.savedVersion = versionAtSave;
    renderTabs();
    setStatus("Saved " + p, false);
    if (sessionId) loadChanges();
  } catch (error) {
    setStatus(error.message, true);
  }
}

async function reloadOpenFiles() {
  let skipped = false;
  for (const [p, entry] of Array.from(open.entries())) {
    if (isDirty(entry)) {
      skipped = true;
      continue;
    }
    try {
      const data = await getJson("/api/file?path=" + encodeURIComponent(p));
      if (open.get(p) !== entry || isDirty(entry)) continue;
      entry.disk = data.content;
      if (data.content !== entry.model.getValue()) {
        entry.model.setValue(data.content);
        entry.savedVersion = entry.model.getAlternativeVersionId();
      }
    } catch (error) {
      if (error.status === 404 && open.get(p) === entry && !isDirty(entry)) closeTab(p, true);
    }
  }
  renderTabs();
  refreshStatus();
  if (skipped) setStatus("Some files have unsaved edits, so they were not refreshed from disk.", false);
}

async function refreshWorkspace() {
  try {
    await loadDir("", $("tree"), 0);
    await reloadOpenFiles();
  } catch (error) {
    setStatus(error.message, true);
  }
}

function loadMonaco() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = MONACO_BASE + "/vs/loader.js";
    script.onerror = () => reject(new Error("The editor files could not be loaded."));
    script.onload = () => {
      window.require.config({ paths: { vs: MONACO_BASE + "/vs" } });
      window.require(
        ["vs/editor/editor.main"],
        () => resolve(window.monaco),
        (error) => reject(error instanceof Error ? error : new Error("The editor could not start."))
      );
    };
    document.head.append(script);
  });
}

function themeName() {
  return theme.classList.contains("light") ? "platform-light" : "platform-dark";
}

function createEditor() {
  monaco.editor.defineTheme("platform-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: { "editor.background": "#101116", "editorGutter.background": "#101116" }
  });
  monaco.editor.defineTheme("platform-light", {
    base: "vs",
    inherit: true,
    rules: [],
    colors: { "editor.background": "#ffffff" }
  });
  editor = monaco.editor.create($("editor"), {
    model: null,
    automaticLayout: true,
    theme: themeName(),
    fontFamily: '"Cascadia Code", "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace',
    fontSize: 13,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    renderWhitespace: "selection",
    padding: { top: 8 },
    readOnly: running
  });

}

/* ---------- changes and diff ---------- */

function highlightChanges() {
  for (const row of document.querySelectorAll("#changes-list .change")) {
    row.classList.toggle("active", row.dataset.path === diffPath);
  }
}

function disposeDiffModels() {
  if (!diffModels) return;
  for (const model of diffModels) model.dispose();
  diffModels = null;
}

function closeDiff() {
  diffPath = null;
  $("diff").hidden = true;
  if (diffEditor) diffEditor.setModel(null);
  disposeDiffModels();
  highlightChanges();
  refreshStatus();
}

async function showDiff(file) {
  if (!monaco) {
    setStatus("The editor is still loading.", true);
    return;
  }
  if (diffPath) closeDiff();
  const id = sessionId;
  try {
    const modified = await getJson("/api/file?path=" + encodeURIComponent(file.path));
    const originalText =
      file.status === "created" ? "" : (await getJson("/api/original?sessionId=" + encodeURIComponent(id) + "&path=" + encodeURIComponent(file.path))).content;

    if (sessionId !== id || diffPath) return;
    view("center");
    if (!diffEditor) {
      diffEditor = monaco.editor.createDiffEditor($("diff-editor"), {
        automaticLayout: true,
        readOnly: true,
        originalEditable: false,
        renderSideBySide: true,
        ignoreTrimWhitespace: false,
        renderOverviewRuler: false,
        fontFamily: '"Cascadia Code", "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace',
        fontSize: 13,
        minimap: { enabled: false },
        scrollBeyondLastLine: false
      });
    }

    const originalModel = monaco.editor.createModel(
      originalText,
      undefined,
      monaco.Uri.from({ scheme: "workspace-original", path: "/" + file.path })
    );
    const modifiedModel = monaco.editor.createModel(
      modified.content,
      undefined,
      monaco.Uri.from({ scheme: "workspace-modified", path: "/" + file.path })
    );
    diffEditor.setModel({ original: originalModel, modified: modifiedModel });
    disposeDiffModels();
    diffModels = [originalModel, modifiedModel];

    diffPath = file.path;
    $("diff-title").textContent = file.path + (file.status === "created" ? " (new file)" : " (changed by the agent)");
    $("diff-revert").textContent = file.status === "created" ? "Delete this file" : "Revert this file";
    $("diff").hidden = false;
    $("save").disabled = true;
    highlightChanges();
    setStatus("Reviewing changes to " + file.path, false);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function renderChanges(files) {
  if (diffPath && !files.some((file) => file.path === diffPath)) closeDiff();
  $("changes").hidden = files.length === 0;
  log.scrollTop = log.scrollHeight;
  $("undo").hidden = !files.length || running;
  $("changes-title").textContent = files.length === 1 ? "1 file changed" : files.length + " files changed";

  const list = $("changes-list");
  list.textContent = "";
  for (const file of files) {
    const row = document.createElement("div");
    row.className = "change";
    row.dataset.path = file.path;
    row.tabIndex = 0;

    const badge = document.createElement("span");
    badge.className = "badge " + file.status;
    badge.textContent = file.status === "created" ? "new" : "edited";
    const name = document.createElement("span");
    name.className = "change-name";
    name.textContent = file.path;
    name.title = file.path;
    row.append(badge, name);

    row.addEventListener("click", () => showDiff(file));
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        showDiff(file);
      }
    });
    list.append(row);
  }
  highlightChanges();
}

async function loadChanges() {
  try {
    const id = sessionId;
    if (!id) return;
    const data = await getJson("/api/changes?sessionId=" + encodeURIComponent(id));
    if (sessionId === id) renderChanges(data.files);
  } catch (error) {
    setStatus(error.message, true);
  }
}

/* ---------- agent panel ---------- */

let canResume = false;
let originalProvider = "";
let loadingSession = false;
const theme = document.documentElement;
theme.classList.toggle("light", localStorage.getItem("theme") === "light");

function view(name) {
  $("app").dataset.view = name;
  requestAnimationFrame(() => {
    if (editor) editor.layout();
    if (diffEditor) diffEditor.layout();
  });
}

function addStep(kind, text, label) {
  const row = document.createElement("div");
  row.className = "step " + kind;
  if (label) {
    const strong = document.createElement("strong");
    strong.textContent = label;
    row.append(strong, " ");
  }
  if (text.length > 200 && (kind === "tool" || kind === "result")) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = preview(text, 100);
    const pre = document.createElement("pre");
    pre.textContent = text;
    details.append(summary, pre);
    row.append(details);
  } else row.append(text);
  log.append(row);
  log.scrollTop = log.scrollHeight;
}

function setRunning(value) {
  running = value;
  for (const id of ["new-chat", "new-file", "create", "ask", "demo", "task", "provider", "run", "diff-revert"]) {
    $(id).disabled = value;
  }
  $("run").hidden = value;
  $("cancel").hidden = !value;
  $("live").textContent = value ? "Running" : "Ready";
  $("live").classList.toggle("busy", value);
  if (editor) editor.updateOptions({ readOnly: value });
  refreshStatus();
}

function hideApproval() {
  pendingRequest = null;
  $("approval").hidden = true;
}

function showApproval(event) {
  const call = toolCalls[event.toolCallId];
  pendingRequest = event.requestId;
  $("approval-reason").textContent = event.reason;
  $("approval-detail").textContent = JSON.stringify(call.input, null, 2);
  $("approval").hidden = false;
  log.scrollTop = log.scrollHeight;
  $("live").textContent = "Review";
  $("allow").disabled = $("deny").disabled = false;
}

async function answer(allow) {
  if (!pendingRequest) return;
  const requestId = pendingRequest;
  $("allow").disabled = $("deny").disabled = true;
  try {
    await api("/api/approve", { requestId, allow });
    if (pendingRequest === requestId) hideApproval();
  } catch (error) {
    addStep("error", error.message);
    $("allow").disabled = $("deny").disabled = false;
  }
}

function resetLog() {
  log.textContent = "";
  toolCalls = Object.create(null);
  canResume = false;
  hideApproval();
}

function updateHint() {
  const name = $("provider").value;
  const continuation = canResume && originalProvider === name;
  const hints = {
    demo: "Scripted demo · Creates a sample file after approval. No AI.",
    openrouter: "OpenRouter · Set OPENROUTER_API_KEY and AGENT_MODEL.",
    anthropic: "Anthropic · Set ANTHROPIC_API_KEY in your terminal.",
    compatible: "Chat Completions · Set AGENT_MODEL and your endpoint in the terminal."
  };
  $("hint").textContent = continuation && name !== "demo"
    ? "Following up on this session. Choose New to start fresh." : hints[name];
  $("task").placeholder = name === "demo" ? "Run the sample task…" : continuation ? "Ask a follow-up…" : "Describe a task…";
}

function handle(event, replay = false) {
  switch (event.type) {
    case "session.started":
      originalProvider = event.provider || "demo";
      $("provider").value = originalProvider;
      addStep("user", event.task || "Saved session");
      break;
    case "agent.message":
      addStep("agent", event.text);
      break;
    case "tool.requested":
      toolCalls[event.toolCallId] = event;
      addStep("tool", JSON.stringify(event.input, null, 2), event.name);
      break;
    case "approval.requested":
      if (!replay) showApproval(event);
      break;
    case "tool.completed":
      hideApproval();
      if (!replay) $("live").textContent = "Running";
      addStep(event.isError ? "error" : "result", event.output);
      break;
    case "session.completed":
    case "session.failed": {
      canResume = event.type === "session.completed";
      const usage = (event.inputTokens || 0) + (event.outputTokens || 0);
      const stats = event.iterations ? " · " + event.iterations + " calls" + (usage ? " · " + usage + " tokens" : "") : "";
      addStep(canResume ? "session" : "error", (canResume ? "Completed" : event.error) + stats);
      if (!replay) {
        if (source) source.close();
        source = null;
        setRunning(false);
        hideApproval();
        refreshWorkspace();
        loadChanges();
        loadHistory();
        updateHint();
      }
      break;
    }
  }
}

function connect() {
  if (source) source.close();
  const stream = new EventSource("/api/events?sessionId=" + encodeURIComponent(sessionId) + "&token=" + encodeURIComponent(token));
  source = stream;
  stream.onopen = resetLog;
  stream.onmessage = message => {
    const event = JSON.parse(message.data);
    if (source === stream && event.sessionId === sessionId) handle(event);
  };
  stream.onerror = () => {
    if (stream !== source) return;
    if (stream.readyState === EventSource.CLOSED) {
      setRunning(false);
      hideApproval();
      addStep("error", "Connection closed. Refresh to check the current run.");
    } else setStatus("Reconnecting to the agent…", true);
  };
}

async function loadHistory() {
  try {
    const { sessions } = await getJson("/api/sessions");
    const list = $("history");
    list.replaceChildren();
    if (!sessions.length) {
      const note = document.createElement("div");
      note.className = "note";
      note.textContent = "No saved sessions yet.";
      list.append(note);
    }
    for (const session of sessions) {
      const row = document.createElement("button");
      row.className = "past " + session.status + (session.sessionId === sessionId ? " active" : "");
      row.textContent = session.task;
      row.title = session.task + " · " + session.status;
      const meta = document.createElement("small");
      meta.textContent = session.provider + " · " + new Date(session.startedAt).toLocaleString(undefined, {day:"numeric", month:"short", hour:"2-digit", minute:"2-digit"});
      row.append(meta);
      row.onclick = () => openSession(session.sessionId);
      list.append(row);
    }
  } catch (error) { setStatus(error.message, true); }
}

async function openSession(id) {
  if (running || loadingSession) return;
  loadingSession = true;
  try {
    const data = await getJson("/api/session?sessionId=" + encodeURIComponent(id));
    if (running) return;
    sessionId = id;
    closeDiff();
    renderChanges([]);
    resetLog();
    view("agent");
    if (data.running) {
      setRunning(true);
      connect();
    } else {
      for (const event of data.events) handle(event, true);
      updateHint();
      await loadChanges();
    }
    await loadHistory();
  } catch (error) { setStatus(error.message, true); }
  finally { loadingSession = false; }
}

function newChat() {
  if (running || loadingSession) return;
  sessionId = null;
  resetLog();
  closeDiff();
  renderChanges([]);
  $("task").value = "";
  updateHint();
  loadHistory();
  view("agent");
  $("task").focus();
}

$("compose").addEventListener("submit", async event => {
  event.preventDefault();
  if (running || loadingSession) return;
  const provider = $("provider").value;
  const task = provider === "demo" ? "Create and verify a sample file" : $("task").value.trim();
  if (!task) { $("task").focus(); return; }
  if (provider === "demo" && $("task").value.trim() && !confirm("Demo ignores typed instructions. Run the sample task instead?")) return;
  if ([...open.values()].some(isDirty)) {
    setStatus("Please save or close unsaved files before starting a run.", true);
    return;
  }
  const parentId = canResume && originalProvider === provider && provider !== "demo" ? sessionId : undefined;
  setRunning(true);
  view("agent");
  try {
    const data = await api("/api/run", { task, provider, parentId });
    sessionId = data.sessionId;
    if (provider !== "demo") $("task").value = "";
    closeDiff();
    renderChanges([]);
    resetLog();
    connect();
  } catch (error) {
    addStep("error", error.message);
    setRunning(false);
  }
});

async function createFile() {
  if (!editor || running) return;
  const name = prompt("File path in an existing workspace folder", "untitled.txt");
  if (!name || !name.trim()) return;
  try {
    const path = name.trim().replaceAll("\\", "/");
    await api("/api/save", { path, content: "", expected: null });
    await refreshWorkspace();
    await openFile(path);
  } catch (error) { setStatus(error.message, true); }
}
$("create").onclick = $("new-file").onclick = createFile;
$("save").onclick = saveActive;
$("theme").onclick = () => {
  const light = theme.classList.toggle("light");
  localStorage.setItem("theme", light ? "light" : "dark");
  if (monaco) monaco.editor.setTheme(themeName());
};
$("ask").onclick = () => { view("agent"); $("task").focus(); };
$("demo").onclick = () => {
  $("provider").value = "demo";
  updateHint();
  $("compose").requestSubmit();
};
$("refresh-sessions").onclick = loadHistory;
$("new-chat").onclick = newChat;
for (const button of document.querySelectorAll("#mobile button")) {
  button.onclick = () => view(button.dataset.view);
}

$("allow").addEventListener("click", () => answer(true));
$("deny").addEventListener("click", () => answer(false));
$("provider").addEventListener("change", updateHint);
$("refresh").addEventListener("click", refreshWorkspace);
$("diff-close").addEventListener("click", closeDiff);

$("diff-revert").addEventListener("click", async () => {
  if (!diffPath) return;
  const p = diffPath;
  const question = $("diff-revert").textContent === "Delete this file"
    ? "Delete " + p + "? The agent created it."
    : "Revert " + p + " to how it was before the agent changed it?";
  if (!confirm(question)) return;
  try {
    await api("/api/revert", { path: p, sessionId });
    closeDiff();
    await refreshWorkspace();
    await loadChanges();
    setStatus("Reverted " + p, false);
  } catch (error) {
    setStatus(error.message, true);
  }
});

$("cancel").addEventListener("click", async () => {
  try {
    await api("/api/cancel?sessionId=" + encodeURIComponent(sessionId));
  } catch (error) {
    addStep("error", error.message);
  }
});

$("undo").addEventListener("click", async () => {
  try {
    if (!confirm("Restore all files changed by this run?")) return;
    const data = await api("/api/undo", { sessionId: sessionId });
    addStep("session", data.restored.length > 0 ? "Restored " + data.restored.length + " file(s)" : "Nothing to undo");
    $("undo").hidden = true;
    closeDiff();
    await refreshWorkspace();
    await loadChanges();
  } catch (error) {
    addStep("error", error.message);
  }
});

window.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key === "Enter" && event.target === $("task")) {
    event.preventDefault();
    $("compose").requestSubmit();
  }
  if (event.key.toLowerCase() === "i") {
    event.preventDefault();
    $("ask").click();
  }
  if (event.key.toLowerCase() === "s") {
    event.preventDefault();
    saveActive();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (Array.from(open.values()).some(isDirty)) {
    event.preventDefault();
    event.returnValue = "";
  }
});

/* ---------- start ---------- */

async function init() {
  try {
    const state = await getJson("/api/state");
    $("workspace").textContent = state.workspace.split(/[\\/]/).pop() || state.workspace;
    $("shell").textContent = state.shell === "docker" ? "Docker · read only" : state.shell === "ask" ? "Host shell" : "Shell off";
    $("workspace").title = state.workspace;
    for (const name of state.providers) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = ({ demo: "Demo", anthropic: "Anthropic", openrouter: "OpenRouter", compatible: "OpenAI compatible" })[name] || name;
      $("provider").append(option);
    }
    $("provider").value = state.defaultProvider;
    updateHint();
    await loadHistory();
    if (state.sessionId) {
      sessionId = state.sessionId;
      if (state.running) { setRunning(true); view("agent"); connect(); }
      else await openSession(sessionId);
    }
  } catch (error) {
    addStep("error", "Could not reach the server. Open the URL printed in the terminal.");
    $("empty-text").textContent = "Could not reach the server.";
    return;
  }

  try {
    await loadDir("", $("tree"), 0);
  } catch (error) {
    setStatus(error.message, true);
  }

  try {
    monaco = await loadMonaco();
    createEditor();
    showEditorOrHint();
    refreshStatus();
  } catch (error) {
    $("empty-text").textContent = "The editor could not load: " + error.message;
    setStatus(error.message, true);
  }
}

init();
</script>
</body>
</html>
`;

export function renderPage(): string {
  return PAGE;
}
