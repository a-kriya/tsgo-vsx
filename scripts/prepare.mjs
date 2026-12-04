// Rewrites the upstream extension source in place before upstream's own
// release task packages it:
//   - publishes under our Open VSX ID instead of TypeScriptTeam.native-preview
//   - declares the license (Open VSX rejects uploads without one)
//   - points the repository, homepage and issue links at this repo
//   - removes telemetry and the experimentation service
//   - marks the README and display name as an unofficial build
//
// Usage: node scripts/prepare.mjs <path to upstream/packages/vscode-typescript>
// Env:   OVSX_NAMESPACE, OVSX_NAME, GITHUB_REPOSITORY (owner/repo of this repo)
//
// Run it after `npm ci` in the upstream checkout: renaming the workspace
// package first would put it out of step with upstream's lockfile.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fail, repoUrl as getRepoUrl, requireEnv, warn } from "./lib.mjs";

const extensionDir = process.argv[2] && path.resolve(process.argv[2]);
if (!extensionDir || !fs.existsSync(path.join(extensionDir, "package.json"))) {
    fail("Usage: node scripts/prepare.mjs <upstream extension directory>");
}

const namespace = requireEnv("OVSX_NAMESPACE");
const name = requireEnv("OVSX_NAME");
const repoUrl = getRepoUrl();
const stubsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "stubs");

// --- package.json -----------------------------------------------------------

const packageJsonPath = path.join(extensionDir, "package.json");
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
const upstreamId = `${packageJson.publisher}.${packageJson.name}`;
const upstreamDisplayName = packageJson.displayName;

packageJson.publisher = namespace;
packageJson.name = name;
packageJson.displayName = `${upstreamDisplayName} (unofficial)`;
packageJson.license = "Apache-2.0";
// The registry's repository link comes from this field. Upstream's value
// would make the listing link to Microsoft's repository.
packageJson.repository = { type: "git", url: repoUrl };
packageJson.homepage = repoUrl;
packageJson.bugs = { url: `${repoUrl}/issues` };

// Swap the two Microsoft reporting libraries for no-op stubs at bundle time.
// Upstream's release task runs `bundle:release`, which calls `bundle:desktop`.
const bundleScript = packageJson.scripts?.["bundle:desktop"];
if (typeof bundleScript !== "string" || !/\besbuild\b/.test(bundleScript) || !bundleScript.includes("--bundle")) {
    fail(`Expected an esbuild "bundle:desktop" script in ${packageJsonPath}; upstream's build has changed. Got: ${JSON.stringify(bundleScript)}`);
}
if (!/\bbundle:desktop\b/.test(packageJson.scripts["bundle:release"] ?? "")) {
    fail(`Expected "bundle:release" to run "bundle:desktop" in ${packageJsonPath}; upstream's build has changed.`);
}
const aliases = {
    "@vscode/extension-telemetry": path.join(stubsDir, "extension-telemetry.mjs"),
    "vscode-tas-client": path.join(stubsDir, "tas-client.mjs"),
};
for (const [moduleName, stubPath] of Object.entries(aliases)) {
    if (!fs.existsSync(stubPath)) {
        fail(`Missing stub ${stubPath}`);
    }
    if (!packageJson.dependencies?.[moduleName]) {
        warn(`Upstream no longer depends on ${moduleName}; its stub is now unused.`);
    }
}
packageJson.scripts["bundle:desktop"] = bundleScript
    + Object.entries(aliases).map(([moduleName, stubPath]) => ` "--alias:${moduleName}=${stubPath}"`).join("");

fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, undefined, 4) + "\n");

// --- telemetry key ----------------------------------------------------------

// The stubs ignore the key, but removing it keeps Microsoft's key out of the
// published bundle entirely. Fail if it has moved: that means telemetry was
// rewired upstream and this script needs a look before anything is published.
const utilPath = path.join(extensionDir, "src", "util.ts");
const keyPattern = /(\bexport const aiConnectionString\s*=\s*)"[^"\n]+"/;
replaceInFile(utilPath, keyPattern, `$1""`, { required: true, what: "the telemetry key (aiConnectionString)" });

// Ask the language server not to produce telemetry events at all. Not
// load-bearing (the stub drops them anyway), so only warn if it has moved.
const clientPath = path.join(extensionDir, "src", "client.ts");
replaceInFile(clientPath, /\benableTelemetry:\s*true\b/, "enableTelemetry: false", { required: false, what: "the language server's enableTelemetry option" });

// --- README -----------------------------------------------------------------

const readmePath = path.join(extensionDir, "README.md");
const notice = [
    `> **Unofficial build.** This is \`${namespace}.${name}\`, a rebuild of Microsoft's`,
    `> [${upstreamDisplayName}](https://github.com/microsoft/TypeScript/tree/main/packages/vscode-typescript) extension`,
    `> (\`${upstreamId}\` on the Visual Studio Marketplace) for editors that use Open VSX.`,
    `> It is not published, endorsed or supported by Microsoft.`,
    `>`,
    `> - Built automatically from upstream's release tags by [${repoUrl.replace(/^https?:\/\//, "")}](${repoUrl}).`,
    `> - Differences from the official extension: the extension ID, and telemetry and Microsoft's experimentation service are removed.`,
    `> - Problems with this build (installing, missing versions, packaging): [report them here](${repoUrl}/issues).`,
    ``,
    ``,
].join("\n");
fs.writeFileSync(readmePath, notice + fs.readFileSync(readmePath, "utf8"));

console.log(`Prepared ${upstreamId} ${packageJson.version} as ${namespace}.${name}.`);

function replaceInFile(filePath, pattern, replacement, { required, what }) {
    const source = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : undefined;
    if (source === undefined || !pattern.test(source)) {
        const message = `Could not find ${what} in ${filePath}; upstream has changed.`;
        if (required) {
            fail(message);
        }
        warn(message);
        return;
    }
    fs.writeFileSync(filePath, source.replace(pattern, replacement));
}
