// Checks every built VSIX before it may be published. Fails the build unless:
//   - there is exactly one VSIX per expected target platform
//   - each carries our extension ID, the expected version, its target platform,
//     a license and this repo as its repository
//   - each contains the compiler binary for its platform
//   - no JavaScript in it contains a telemetry key or a Microsoft telemetry or
//     experimentation endpoint
//
// Usage: node scripts/verify-vsix.mjs <directory of .vsix files> <expected version>
// Env:   OVSX_NAMESPACE, OVSX_NAME, GITHUB_REPOSITORY (owner/repo of this repo)
//
// Needs `unzip` on PATH (present on GitHub's runners and on macOS).

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fail, repoUrl, requireEnv, TARGETS } from "./lib.mjs";

const [dir, expectedVersion] = process.argv.slice(2);
if (!dir || !expectedVersion) {
    fail("Usage: node scripts/verify-vsix.mjs <directory of .vsix files> <expected version>");
}
const namespace = requireEnv("OVSX_NAMESPACE");
const name = requireEnv("OVSX_NAME");
const expectedRepoUrl = repoUrl();

// Strings that only appear when a reporting library or its key is bundled.
// The hostnames were taken from an unmodified upstream build of 1.0.2.
const forbidden = [
    { what: "Application Insights endpoint", pattern: /applicationinsights/i },
    { what: "Application Insights endpoint", pattern: /services\.visualstudio\.com/i },
    { what: "Microsoft 1DS collector endpoint", pattern: /events\.data\.microsoft\.com/i },
    { what: "experimentation service endpoint", pattern: /exp-tas\.com/i },
    { what: "telemetry connection string", pattern: /InstrumentationKey=/i },
    { what: "telemetry key", pattern: /\b[0-9a-f]{32}-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}-\d{4}\b/i },
];

const problems = [];
const files = fs.readdirSync(dir).filter(file => file.endsWith(".vsix")).sort();
const seenTargets = new Map();

for (const file of files) {
    const vsixPath = path.join(dir, file);
    const problem = message => problems.push(`${file}: ${message}`);

    const entries = new Set(unzip(["-Z1", vsixPath]).toString("utf8").split("\n").filter(Boolean));
    const read = entry => (entries.has(entry) ? unzip(["-p", vsixPath, entry]).toString("utf8") : undefined);

    // Identity, as the registry will read it.
    const manifest = read("extension.vsixmanifest") ?? "";
    const identity = /<Identity\b[^>]*>/.exec(manifest)?.[0] ?? "";
    const attribute = attr => new RegExp(`\\b${attr}="([^"]*)"`).exec(identity)?.[1];
    const target = attribute("TargetPlatform");
    expectEqual(problem, "manifest publisher", attribute("Publisher"), namespace);
    expectEqual(problem, "manifest name", attribute("Id"), name);
    expectEqual(problem, "manifest version", attribute("Version"), expectedVersion);
    if (!TARGETS.includes(target)) {
        problem(`unexpected target platform ${JSON.stringify(target)}`);
    }
    else if (seenTargets.has(target)) {
        problem(`duplicate target ${target} (also ${seenTargets.get(target)})`);
    }
    else {
        seenTargets.set(target, file);
    }

    // package.json must agree with the manifest.
    const packageJson = JSON.parse(read("extension/package.json") ?? "{}");
    expectEqual(problem, "package.json publisher", packageJson.publisher, namespace);
    expectEqual(problem, "package.json name", packageJson.name, name);
    expectEqual(problem, "package.json version", packageJson.version, expectedVersion);
    expectEqual(problem, "package.json license", packageJson.license, "Apache-2.0");
    expectEqual(problem, "package.json repository", packageJson.repository?.url, expectedRepoUrl);
    if (!/unofficial/i.test(packageJson.displayName ?? "")) {
        problem(`display name ${JSON.stringify(packageJson.displayName)} does not say this is an unofficial build`);
    }
    if (![...entries].some(entry => /^extension\/LICENSE(\.[a-z]+)?$/i.test(entry))) {
        problem("no LICENSE file");
    }
    if (!/unofficial build/i.test(read("extension/readme.md") ?? read("extension/README.md") ?? "")) {
        problem("README does not carry the unofficial-build notice");
    }

    // The compiler binary for this platform.
    const main = packageJson.main?.replace(/^\.\//, "");
    if (!main || !entries.has(`extension/${main}`)) {
        problem(`entry point ${JSON.stringify(packageJson.main)} is missing`);
    }
    if (![...entries].some(entry => /^extension\/node_modules\/@typescript\/[^/]+\/lib\/tsc(\.exe)?$/.test(entry))) {
        problem("no compiler binary under node_modules/@typescript/*/lib/");
    }

    // Telemetry: scan all JavaScript in the package, not only the entry point.
    const scripts = [...entries].filter(entry => /\.(c|m)?js$/.test(entry));
    for (const entry of scripts) {
        const source = read(entry);
        for (const { what, pattern } of forbidden) {
            const match = pattern.exec(source);
            if (match) {
                problem(`${entry} contains telemetry: ${what} (${JSON.stringify(match[0])})`);
            }
        }
    }

    console.log(`checked ${file}: ${target}, ${entries.size} files, ${scripts.length} scripts scanned`);
}

for (const target of TARGETS) {
    if (!seenTargets.has(target)) {
        problems.push(`no VSIX for target ${target}`);
    }
}

if (problems.length) {
    fail(`VSIX verification failed:\n${problems.map(p => `  - ${p}`).join("\n")}`);
}
console.log(`All ${files.length} VSIX files verified as ${namespace}.${name} ${expectedVersion} with no telemetry.`);

function expectEqual(problem, what, actual, expected) {
    if (actual !== expected) {
        problem(`${what} is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
    }
}

function unzip(args) {
    return execFileSync("unzip", args, { maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}
