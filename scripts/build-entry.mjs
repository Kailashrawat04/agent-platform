import { build } from "esbuild";
import path from "node:path";
import { readFile, readdir, writeFile } from "node:fs/promises";

// Bundle only executable code. Collect the license files of included dependencies.
export async function buildEntry(entry, outfile) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    metafile: true,
    outfile,
    platform: "node",
    target: "node22",
    format: "esm",
    banner: {
      js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
    },
    legalComments: "eof",
  });
  const modules = new Set();
  for (const file of Object.keys(result.metafile.inputs)) {
    const normalized = path.resolve(file).split(path.sep).join("/");
    const index = normalized.lastIndexOf("/node_modules/");
    if (index === -1) continue;
    const prefix = normalized.slice(0, index + "/node_modules/".length);
    const parts = normalized.slice(prefix.length).split("/");
    modules.add(prefix + parts.slice(0, parts[0].startsWith("@") ? 2 : 1).join("/"));
  }
  let notices = "";
  for (const folder of modules) {
    const { name, version } = JSON.parse(await readFile(path.join(folder, "package.json"), "utf8"));
    for (const file of await readdir(folder)) {
      if (!/^(licen[cs]e|notice)([.-].*)?$/i.test(file)) continue;
      notices +=
        name +
        " " +
        version +
        " · " +
        file +
        "\n" +
        (await readFile(path.join(folder, file), "utf8")) +
        "\n\n";
    }
  }
  await writeFile(outfile + ".LICENSE.txt", notices);
}
