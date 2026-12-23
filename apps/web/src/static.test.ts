import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { findMonacoRoot, readStaticFile } from "./static.js";

let parent: string;
let root: string;

beforeEach(async () => {
  parent = await mkdtemp(path.join(os.tmpdir(), "static-test-"));
  root = path.join(parent, "min");
  await mkdir(path.join(root, "vs"), { recursive: true });
  await writeFile(path.join(root, "vs", "a.js"), "console.log(1)", "utf8");
  await writeFile(path.join(root, "vs", "notes.txt"), "text", "utf8");
  await writeFile(path.join(parent, "secret.js"), "secret", "utf8");
});

afterEach(async () => {
  await rm(parent, { recursive: true, force: true });
});

test("readStaticFile serves a known file type with the right content type", async () => {
  const file = await readStaticFile(root, "vs/a.js");

  assert.ok(file);
  assert.equal(file.contentType, "text/javascript; charset=utf-8");
  assert.equal(file.body.toString("utf8"), "console.log(1)");
});

test("readStaticFile refuses traversal, unknown types, folders and missing files", async () => {
  const refused = [
    "../secret.js",
    "vs/../../secret.js",
    "%2e%2e/secret.js",
    "vs\\..\\..\\secret.js",
    "vs/notes.txt",
    "vs",
    "vs/missing.js",
    "",
    "vs/a.js\0.txt",
  ];
  for (const requested of refused) {
    assert.equal(await readStaticFile(root, requested), undefined, JSON.stringify(requested));
  }
});

test("findMonacoRoot finds the browser build of the editor", async () => {
  const found = await findMonacoRoot();

  assert.equal(path.basename(found), "min");
  assert.ok(await readStaticFile(found, "vs/loader.js"));
});
