import { buildEntry } from "../../scripts/build-entry.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { strToU8, zipSync } from "fflate";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
await mkdir("dist", { recursive: true });
await buildEntry("../cli/dist/main.js", "dist/cli.mjs");
const xml = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
 <Metadata>
  <Identity Language="en-US" Id="${manifest.name}" Version="${manifest.version}" Publisher="${manifest.publisher}"/>
  <DisplayName>${manifest.displayName}</DisplayName><Description xml:space="preserve">${manifest.description}</Description>
  <Categories>Other</Categories>
  <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${manifest.engines.vscode}"/></Properties>
 </Metadata>
 <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
 <Dependencies/>
 <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>`;
const types = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="vsixmanifest" ContentType="text/xml"/>
 <Default Extension="txt" ContentType="text/plain"/>
 <Default Extension="json" ContentType="application/json"/>
 <Default Extension="cjs" ContentType="application/javascript"/>
 <Default Extension="mjs" ContentType="application/javascript"/>
</Types>`;
delete manifest.devDependencies;
delete manifest.scripts;
const archive = zipSync({
  "[Content_Types].xml": strToU8(types),
  "extension.vsixmanifest": strToU8(xml),
  "extension/package.json": strToU8(JSON.stringify(manifest)),
  "extension/extension.cjs": await readFile("extension.cjs"),
  "extension/dist/cli.mjs.LICENSE.txt": await readFile("dist/cli.mjs.LICENSE.txt"),
  "extension/dist/cli.mjs": await readFile("dist/cli.mjs"),
});
await writeFile("dist/Agent-Platform.vsix", archive);
