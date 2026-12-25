const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { unzipSync } = require("fflate");

test("the VSIX carries a standalone CLI and a command manifest", () => {
  const archive = unzipSync(fs.readFileSync("dist/Agent-Platform.vsix"));
  const manifest = JSON.parse(Buffer.from(archive["extension/package.json"]).toString());
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "agent-vsix-"));
  try {
    assert.ok(archive["extension.vsixmanifest"]);
    assert.ok(archive["[Content_Types].xml"]);
    const entry = path.join(folder, "cli.mjs");
    fs.writeFileSync(entry, archive["extension/dist/cli.mjs"]);
    const run = execFileSync(process.execPath, [entry, "--sessions"], { cwd: folder, encoding: "utf8" });
    assert.match(run, /No saved sessions/);
    assert.equal(manifest.contributes.commands.length, 4);
    assert.deepEqual(Buffer.from(archive["extension/extension.cjs"]), fs.readFileSync("extension.cjs"));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
