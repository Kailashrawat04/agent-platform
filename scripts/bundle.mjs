import { cp, mkdir } from "node:fs/promises";
import { buildEntry } from "./build-entry.mjs";

const dest = "dist/portable";
await mkdir(dest, { recursive: true });
await buildEntry("apps/web/dist/main.js", dest + "/web.mjs");
await buildEntry("apps/cli/dist/parallel.js", dest + "/parallel.mjs");
await buildEntry("packages/llm/dist/check.js", dest + "/check.mjs");
for (const file of ["cli.mjs", "cli.mjs.LICENSE.txt", "Agent-Platform.vsix"]) {
  await cp("apps/vscode/dist/" + file, dest + "/" + file);
}
const monaco = "apps/web/node_modules/monaco-editor";
await cp(monaco + "/min/vs", dest + "/monaco/vs", { recursive: true, dereference: true });
for (const file of ["LICENSE", "ThirdPartyNotices.txt"]) {
  await cp(monaco + "/" + file, dest + "/monaco/" + file);
}
console.log("Portable app ready. Run node dist/portable/web.mjs");
