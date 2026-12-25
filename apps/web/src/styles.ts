export const STYLES = String.raw`
:root {
  color-scheme: dark;
  --bg: #15161d;
  --panel: #101116;
  --line: #2a2c37;
  --text: #ececf3;
  --muted: #a1a3b5;
  --editor: #b3a4ff;
  --agent: #b3a4ff;
  --on-agent: #1e1744;
  --ok: #68dfb5;
  --bad: #ff938f;
  --hover: #ffffff0d;
  --select: #a594ff21;
  --ui: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --mono: "Cascadia Code", Consolas, Menlo, monospace;
}
:root.light {
  color-scheme: light;
  --bg: #f5f6fa; --panel: #fff; --line: #dedee7; --text: #20212e;
  --muted: #606478; --editor: #6650ce; --agent: #5947c4; --on-agent: #fff;
  --ok: #05745d; --bad: #b52c32; --hover: #1311310b; --select: #8172e827;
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
  grid-template-columns: clamp(210px, 18vw, 285px) minmax(0, 1fr) clamp(345px, 29vw, 495px);
  grid-template-rows: 54px minmax(0, 1fr) 30px;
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
#top { align-items: center; padding: 0 16px; gap: 10px; }
#top h1 { font-size: 15px; letter-spacing: -.45px; }
#top svg, #live { flex: none; }
.sep { opacity: .4; margin: 0 3px; }
#shell, #live { white-space: nowrap; font-size: 12px; }
#shell { color: var(--muted); padding-right: 14px; margin-right: 4px; border-right: 1px solid var(--line); }
#live::before, .past::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 8px; border-radius: 50%; background: var(--ok); }
#live.busy::before, .past.running::before { background: var(--editor); }
.past.failed::before { background: var(--bad); }
#theme, #refresh, #new-file, #refresh-sessions { font-size: 18px; }
.panel-head { min-height: 46px; border-bottom: 1px solid var(--line); padding: 6px 10px 6px 16px; }
.panel-head > span { font-size: 11px; text-transform: uppercase; letter-spacing: 1.1px; }
#agent .panel-head > span { color: var(--agent); }
#tree, #history { padding: 8px; }
#tree { flex: 1 1 55%; }
#history { flex: 1 1 45%; overflow: auto; }
.history-title { border-top: 1px solid var(--line); }
.item { height: 29px; border-radius: 5px; gap: 7px; }
.item.file .arrow { color: var(--editor); font: 12px var(--mono); }
.note { line-height: 1.65; padding: 10px; }
.past { cursor: pointer; padding: 10px; text-align: left; background: none; width: 100%; border-radius: 7px; border: 0; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.past:hover { background: var(--hover); }
.past.active { background: var(--select); }
.past small { display: block; color: var(--muted); padding: 4px 0 0 15px; }
#editor-bar { display: flex; background: var(--bg); border-bottom: 1px solid var(--line); align-items: center; padding-right: 8px; }
#tabs { min-width: 0; flex: 1; min-height: 45px; border: none; }
#tabs:empty:before { content: "Editor"; margin: auto 16px; font-weight: 500; color: var(--muted); }
.ghost:disabled { opacity: .45; cursor: default; }
#empty { background: radial-gradient(ellipse at center, var(--select),transparent 65%), radial-gradient(var(--line) .7px, transparent .8px); background-size: 100% 100%, 18px 18px; overflow: auto; }
.welcome { margin: auto; width: min(100%, 315px); }
.welcome h2 { font-size: 28px; font-weight: 600; color: var(--text); margin: 8px 0; letter-spacing: -1px; }
.welcome p { font-size: 14px; margin: 0 0 25px; }
#actions { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
#actions button { width: 100%; height: 48px; display: flex; gap: 12px; padding: 0 16px; align-items: center; color: var(--text); background: none; border: 0; cursor: pointer; }
#actions button + button { border-top: 1px solid var(--line); }
#actions button span { font-size: 18px; color: var(--editor); width: 18px; }
#actions button:hover { background: var(--hover); }
kbd { margin-left: auto; font-size: 11px; color: var(--muted); }
#agent { overflow: auto; }
#log { min-height: 70px; padding: 18px; }
#log:empty::before { content: "Start a task"; font-size: 17px; font-weight: 600; display: block; margin: 4px 0 8px; }
#log:empty::after { content: "Use the demo to try an approval and review a diff. Choose a configured model to work on your own task."; color: var(--muted); line-height: 1.7; }
.step { line-height: 1.65; }
.step.user { background: var(--select); color: var(--text); padding: 10px 13px; margin-bottom: 18px; border-radius: 9px; }
.step.user::before,.step.user::after { display: none; }
.step.session { color: var(--muted); font-size: 12px; }
.step details summary { cursor: pointer; color: var(--muted); }
.step pre { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 280px; overflow: auto; }
#compose { padding: 14px; border: none; }
.input-box { padding: 4px 10px 10px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); }
.input-box:focus-within { border-color: var(--editor); }
#compose textarea { border: none; outline: none; resize: vertical; padding: 10px 4px; font-size: 14px; }
#hint { margin: 0 2px 9px; font-size: 12px; }
#compose select { max-width: 65%; font-size: 12px; }
.controls button.primary { padding: 6px 15px; }
#changes-head { border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: space-between; }
#changes-title { border: none; }
#changes-list { max-height: 14vh; }
#approval { border-color: var(--ok); }
#mobile { display: none; }
#status { gap: 5px; }
#status-right { white-space: nowrap; }
@media(max-width: 870px) {
  #app { grid-template-columns: minmax(0,1fr); grid-template-rows: 46px 38px minmax(0, 1fr) 28px; grid-template-areas: "top" "mobile" "body" "status"; }
  #mobile { grid-area: mobile; display: flex; border-bottom: 1px solid var(--line); }
  #mobile button { flex: 1; background: none; border: 0; color: var(--muted); }
  #app[data-view="files"] button[data-view="files"], #app[data-view="center"] button[data-view="center"], #app[data-view="agent"] button[data-view="agent"] { background: var(--select); color: var(--editor); }
  #agent, #center, #files { display: none; grid-area: body; }
  #app[data-view="agent"] #agent, #app[data-view="center"] #center, #app[data-view="files"] #files { display: flex; }
  #shell, #status-right, .sep { display: none; }
  #top { padding: 0 8px; gap: 6px; }
  #top h1 { font-size: 13px; }
  #workspace { font-size: 10px; }
}
`;
