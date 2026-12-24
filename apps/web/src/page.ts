const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent platform</title>
<style>
:root {
  color-scheme: light dark;
  --bg: #f3f4f7;
  --panel: #ffffff;
  --line: #d9dde4;
  --text: #1d2430;
  --muted: #647082;
  --editor: #5b50b8;
  --agent: #0f7f86;
  --on-agent: #ffffff;
  --ok: #1d7a43;
  --bad: #b3261e;
  --hover: rgba(29, 36, 48, 0.06);
  --select: rgba(91, 80, 184, 0.14);
  --ui: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif;
  --mono: "Cascadia Code", "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #12161c;
    --panel: #181d25;
    --line: #2a313d;
    --text: #d6dce5;
    --muted: #8b96a5;
    --editor: #a094f0;
    --agent: #4fc3c8;
    --on-agent: #0b1d1f;
    --ok: #5cc98a;
    --bad: #f2877f;
    --hover: rgba(214, 220, 229, 0.07);
    --select: rgba(160, 148, 240, 0.2);
  }
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body { margin: 0; background: var(--bg); color: var(--text); font: 13px/1.45 var(--ui); overflow: hidden; }
[hidden] { display: none !important; }
button, select, textarea { font: inherit; color: inherit; }
button:focus-visible, select:focus-visible, textarea:focus-visible, .item:focus-visible, .tab:focus-visible {
  outline: 2px solid var(--editor);
  outline-offset: -2px;
}

#app {
  display: grid;
  height: 100%;
  grid-template-columns: 240px minmax(0, 1fr) 380px;
  grid-template-rows: 38px minmax(0, 1fr) 26px;
  grid-template-areas: "top top top" "files center agent" "status status status";
}
@media (max-width: 1100px) { #app { grid-template-columns: 200px minmax(0, 1fr) 320px; } }

#top { grid-area: top; display: flex; align-items: baseline; gap: 14px; padding: 9px 14px 0; background: var(--panel); border-bottom: 1px solid var(--line); min-width: 0; }
#top h1 { margin: 0; font-size: 13px; font-weight: 650; white-space: nowrap; }
#workspace { color: var(--muted); font-family: var(--mono); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

#files { grid-area: files; display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--line); }
.panel-head { display: flex; align-items: center; justify-content: space-between; padding: 8px 8px 6px 12px; color: var(--muted); font-weight: 600; }
.ghost { border: 0; background: transparent; color: var(--muted); padding: 2px 8px; border-radius: 6px; cursor: pointer; }
.ghost:hover { background: var(--hover); color: var(--text); }
#tree { flex: 1; overflow: auto; padding-bottom: 12px; }
.item { display: flex; align-items: center; gap: 4px; height: 24px; padding-right: 8px; cursor: pointer; white-space: nowrap; user-select: none; }
.item:hover { background: var(--hover); }
.item.active { background: var(--select); }
.item .arrow { flex: 0 0 14px; text-align: center; color: var(--muted); font-size: 10px; }
.note { padding: 8px 12px; color: var(--muted); }

#center { grid-area: center; display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--panel); }
#tabs { display: flex; overflow-x: auto; min-height: 34px; background: var(--bg); border-bottom: 1px solid var(--line); }
.tab { position: relative; display: flex; align-items: center; gap: 6px; padding: 0 6px 0 12px; border-right: 1px solid var(--line); color: var(--muted); cursor: pointer; white-space: nowrap; }
.tab:hover { color: var(--text); }
.tab.active { background: var(--panel); color: var(--text); }
.tab.active::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: var(--editor); }
.tab .dirty { color: var(--editor); }
.tab .close { width: 20px; height: 20px; border: 0; border-radius: 4px; background: transparent; cursor: pointer; font-size: 15px; line-height: 1; color: inherit; }
.tab .close:hover { background: var(--hover); }
#editor-wrap { position: relative; flex: 1; min-height: 0; }
#editor { position: absolute; inset: 0; }
#empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; text-align: center; color: var(--muted); }

#agent { grid-area: agent; display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--line); }
#compose { padding: 12px; border-bottom: 1px solid var(--line); }
#compose textarea { display: block; width: 100%; padding: 8px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); resize: vertical; min-height: 64px; max-height: 240px; }
.controls { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.controls button, .controls select { padding: 5px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); cursor: pointer; }
.controls button:hover { background: var(--hover); }
.controls button:disabled, .controls select:disabled { opacity: 0.5; cursor: not-allowed; }
.controls button.primary { background: var(--agent); border-color: var(--agent); color: var(--on-agent); font-weight: 600; }
.hint { margin: 8px 0 0; color: var(--muted); }
#approval { margin: 12px; padding: 12px; border: 1px solid var(--agent); border-radius: 8px; background: var(--panel); }
#approval p { margin: 0 0 6px; font-weight: 600; }
#approval pre { margin: 0 0 8px; padding: 8px; max-height: 180px; overflow: auto; border: 1px solid var(--line); border-radius: 6px; font: 12px/1.4 var(--mono); white-space: pre-wrap; word-break: break-word; }
#approval .controls { margin-top: 0; }

#changes { margin: 12px 12px 0; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
#changes-title { display: block; padding: 8px 12px; font-weight: 600; border-bottom: 1px solid var(--line); }
#changes-list { max-height: 150px; overflow: auto; }
.change { display: flex; align-items: center; gap: 8px; padding: 5px 12px; cursor: pointer; }
.change:hover { background: var(--hover); }
.change.active { background: var(--select); }
.change-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { flex: none; padding: 0 7px; border: 1px solid var(--line); border-radius: 9px; font-size: 11px; color: var(--muted); }
.badge.created { color: var(--ok); border-color: var(--ok); }
.badge.modified { color: var(--editor); border-color: var(--editor); }
#changes .hint { margin: 0; padding: 6px 12px 8px; font-size: 12px; }

#diff { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; background: var(--panel); }
#diff-head { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid var(--line); }
#diff-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.grow { flex: 1; }
#diff-head button:not(.ghost) { padding: 4px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); cursor: pointer; }
#diff-head button:not(.ghost):hover { background: var(--hover); }
#diff-editor { flex: 1; min-height: 0; }

#log { flex: 1; min-height: 0; overflow: auto; padding: 14px 12px 14px 16px; }
.step { position: relative; padding: 0 0 14px 20px; white-space: pre-wrap; word-break: break-word; }
.step::before { content: ""; position: absolute; left: 0; top: 5px; width: 9px; height: 9px; border-radius: 50%; background: var(--dot, var(--muted)); }
.step::after { content: ""; position: absolute; left: 4px; top: 17px; bottom: 0; width: 1px; background: var(--line); }
.step:last-child::after { display: none; }
.step.agent { --dot: var(--agent); }
.step.tool { --dot: var(--editor); font-family: var(--mono); font-size: 12px; }
.step.result { --dot: var(--ok); color: var(--muted); font-family: var(--mono); font-size: 12px; }
.step.error { --dot: var(--bad); color: var(--bad); }
.step strong { font-weight: 650; }

#status { grid-area: status; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 12px; background: var(--panel); border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; }
#status-left { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#status-left.error { color: var(--bad); }
</style>
</head>
<body>
<div id="app">
  <header id="top">
    <h1>Agent platform</h1>
    <span id="workspace"></span>
  </header>

  <aside id="files" aria-label="Files">
    <div class="panel-head"><span>Files</span><button id="refresh" class="ghost" type="button">Refresh</button></div>
    <div id="tree" role="tree"></div>
  </aside>

  <main id="center">
    <div id="tabs" role="tablist" aria-label="Open files"></div>
    <div id="editor-wrap">
      <div id="editor"></div>
      <div id="empty"><p id="empty-text">Loading the editor...</p></div>
      <div id="diff" hidden>
        <div id="diff-head">
          <span id="diff-title"></span>
          <span class="grow"></span>
          <button id="diff-revert" type="button">Revert this file</button>
          <button id="diff-close" class="ghost" type="button">Close</button>
        </div>
        <div id="diff-editor"></div>
      </div>
    </div>
  </main>

  <aside id="agent" aria-label="Agent">
    <form id="compose">
      <textarea id="task" rows="3" aria-label="Task for the agent" placeholder="What should the agent do?"></textarea>
      <div class="controls">
        <select id="provider" aria-label="Model provider"></select>
        <button id="run" class="primary" type="submit">Run</button>
        <button id="cancel" type="button" disabled>Cancel</button>
        <button id="undo" type="button" hidden>Undo file changes</button>
      </div>
      <p class="hint" id="hint"></p>
    </form>
    <section id="approval" hidden role="alertdialog" aria-labelledby="approval-reason">
      <p id="approval-reason"></p>
      <pre id="approval-detail"></pre>
      <div class="controls">
        <button id="allow" class="primary" type="button">Allow</button>
        <button id="deny" type="button">Deny</button>
      </div>
    </section>
    <section id="changes" hidden aria-label="Files changed by the agent">
      <span id="changes-title"></span>
      <div id="changes-list"></div>
      <p class="hint">Changes made by shell commands are not listed.</p>
    </section>
    <section id="log" aria-live="polite"></section>
  </aside>

  <footer id="status">
    <span id="status-left"></span>
    <span id="status-right">Ctrl+S saves</span>
  </footer>
</div>

<script>
const token = new URLSearchParams(location.search).get("token") || "";
const MONACO_BASE = "/s/" + token + "/monaco";
const $ = (id) => document.getElementById(id);
const log = $("log");
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

let monaco = null;
let editor = null;
let source = null;
let sessionId = null;
let toolCalls = {};
let pendingRequest = null;
let running = false;
let refreshTimer = null;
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
    note.textContent = "This workspace is empty. Ask the agent to create a file.";
    container.append(note);
    return;
  }

  for (const entry of data.entries) {
    const row = document.createElement("div");
    row.className = "item";
    row.dataset.path = entry.path;
    row.style.paddingLeft = 8 + depth * 14 + "px";
    row.tabIndex = 0;
    row.setAttribute("role", "treeitem");

    const arrow = document.createElement("span");
    arrow.className = "arrow";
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
  if (!activePath) $("empty-text").textContent = "Open a file from the list, or ask the agent to create one.";
}

function activate(p) {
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
    const uri = monaco.Uri.from({ scheme: "workspace", path: "/" + p });
    const model = monaco.editor.createModel(data.content, undefined, uri);
    open.set(p, { model: model, savedVersion: model.getAlternativeVersionId(), viewState: null });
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
  const versionAtSave = entry.model.getAlternativeVersionId();
  try {
    await api("/api/save", { path: activePath, content: entry.model.getValue() });
    entry.savedVersion = versionAtSave;
    renderTabs();
    setStatus("Saved " + activePath, false);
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
      if (data.content !== entry.model.getValue()) {
        entry.model.setValue(data.content);
        entry.savedVersion = entry.model.getAlternativeVersionId();
      }
    } catch (error) {
      if (error.status === 404) closeTab(p, true);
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

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshWorkspace, 250);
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
  return darkQuery.matches ? "platform-dark" : "platform-light";
}

function createEditor() {
  monaco.editor.defineTheme("platform-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: { "editor.background": "#181d25", "editorGutter.background": "#181d25" }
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
  darkQuery.addEventListener("change", () => monaco.editor.setTheme(themeName()));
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
  try {
    const modified = await getJson("/api/file?path=" + encodeURIComponent(file.path));
    const originalText =
      file.status === "created" ? "" : (await getJson("/api/original?path=" + encodeURIComponent(file.path))).content;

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
    highlightChanges();
    setStatus("Reviewing changes to " + file.path, false);
  } catch (error) {
    setStatus(error.message, true);
  }
}

function renderChanges(files) {
  if (diffPath && !files.some((file) => file.path === diffPath)) closeDiff();
  $("changes").hidden = files.length === 0;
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
    const data = await getJson("/api/changes");
    renderChanges(data.files);
  } catch (error) {
    setStatus(error.message, true);
  }
}

/* ---------- agent panel ---------- */

function addStep(kind, text, label) {
  const row = document.createElement("div");
  row.className = "step " + kind;
  if (label) {
    const strong = document.createElement("strong");
    strong.textContent = label;
    row.append(strong, " ");
  }
  row.append(text);
  log.append(row);
  row.scrollIntoView({ block: "end" });
}

function setRunning(value) {
  running = value;
  $("run").disabled = value;
  $("cancel").disabled = !value;
  $("task").disabled = value;
  $("provider").disabled = value;
  if (editor) editor.updateOptions({ readOnly: value });
  refreshStatus();
}

function showApproval(event) {
  const call = toolCalls[event.toolCallId];
  pendingRequest = event.requestId;
  $("approval-reason").textContent = event.reason;
  const detail = call ? JSON.stringify(call.input, null, 2) : "";
  $("approval-detail").textContent = detail.length > 1000 ? detail.slice(0, 1000) + "\n...[truncated]" : detail;
  $("approval").hidden = false;
  $("allow").focus();
}

function hideApproval() {
  pendingRequest = null;
  $("approval").hidden = true;
}

async function answer(allow) {
  if (!pendingRequest) return;
  const requestId = pendingRequest;
  hideApproval();
  try {
    await api("/api/approve", { requestId: requestId, allow: allow });
  } catch (error) {
    addStep("error", error.message);
  }
}

function finish() {
  setRunning(false);
  hideApproval();
  if (source) {
    source.close();
    source = null;
  }
  $("undo").hidden = !sessionId;
  refreshWorkspace();
  loadChanges();
}

function handle(event) {
  switch (event.type) {
    case "session.started":
      addStep("session", "Started");
      break;
    case "agent.message":
      addStep("agent", event.text);
      break;
    case "tool.requested":
      toolCalls[event.toolCallId] = event;
      addStep("tool", preview(JSON.stringify(event.input), 160), event.name);
      break;
    case "approval.requested":
      showApproval(event);
      break;
    case "tool.completed":
      hideApproval();
      addStep(event.isError ? "error" : "result", preview(event.output, 240));
      if (!event.isError) scheduleRefresh();
      break;
    case "session.completed":
      addStep("session", "Completed");
      finish();
      break;
    case "session.failed":
      addStep("error", "Failed: " + event.error);
      finish();
      break;
  }
}

function connect() {
  if (source) source.close();
  source = new EventSource("/api/events?token=" + encodeURIComponent(token));
  source.onopen = () => {
    log.textContent = "";
    toolCalls = {};
  };
  source.onmessage = (message) => handle(JSON.parse(message.data));
}

function updateHint() {
  $("hint").textContent =
    $("provider").value === "demo" ? "Demo mode: the model is scripted and ignores your task. No AI is used." : "";
}

$("compose").addEventListener("submit", async (submitEvent) => {
  submitEvent.preventDefault();
  const task = $("task").value.trim();
  if (!task) return;
  log.textContent = "";
  toolCalls = {};
  $("undo").hidden = true;
  closeDiff();
  $("changes").hidden = true;
  hideApproval();
  setRunning(true);
  try {
    const data = await api("/api/run", { task: task, provider: $("provider").value });
    sessionId = data.sessionId;
    connect();
  } catch (error) {
    addStep("error", error.message);
    setRunning(false);
  }
});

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
    await api("/api/revert", { path: p });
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
    await api("/api/cancel");
  } catch (error) {
    addStep("error", error.message);
  }
});

$("undo").addEventListener("click", async () => {
  try {
    const data = await api("/api/undo", { sessionId: sessionId });
    addStep("session", data.restored.length > 0 ? "Restored " + data.restored.length + " file(s)" : "Nothing to undo");
    $("undo").hidden = true;
    await refreshWorkspace();
    await loadChanges();
  } catch (error) {
    addStep("error", error.message);
  }
});

window.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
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
    $("workspace").textContent = state.workspace;
    $("workspace").title = state.workspace;
    for (const name of state.providers) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      $("provider").append(option);
    }
    $("provider").value = state.defaultProvider;
    updateHint();
    if (state.sessionId) {
      sessionId = state.sessionId;
      setRunning(state.running);
      connect();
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
