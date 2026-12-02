// Decides whether there is an upstream release to build and publish.
//
// Finds the newest `vscode-typescript/vX.Y.Z` tag in microsoft/TypeScript (or
// uses the tag given in INPUT_TAG), then asks Open VSX whether every target
// platform of that version is already published under our extension ID.
// Checking each target, not only the latest version, means a publish that
// failed halfway is completed on the next run.
//
// Env:     OVSX_NAMESPACE, OVSX_NAME
//          INPUT_TAG  optional, e.g. "vscode-typescript/v1.0.2" or "1.0.2"
//          FORCE      optional, "true" to build even if everything is published
// Outputs (to $GITHUB_OUTPUT when set): tag, version, needed, missing

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fail, requireEnv, TAG_PREFIX, TARGETS, UPSTREAM_REPO_URL } from "./lib.mjs";

const namespace = requireEnv("OVSX_NAMESPACE");
const name = requireEnv("OVSX_NAME");
const registry = (process.env.OVSX_REGISTRY_URL || "https://open-vsx.org").replace(/\/$/, "");
const force = process.env.FORCE === "true";

const upstreamVersions = listUpstreamVersions();
if (!upstreamVersions.length) {
    fail(`No ${TAG_PREFIX}X.Y.Z tags found in ${UPSTREAM_REPO_URL}.`);
}

let version;
const inputTag = process.env.INPUT_TAG?.trim();
if (inputTag) {
    // Accept "vscode-typescript/v1.0.2", "v1.0.2" or "1.0.2", but only build
    // tags that really exist upstream: this value ends up as a checkout ref.
    version = inputTag.replace(TAG_PREFIX, "").replace(/^v/, "");
    if (!upstreamVersions.includes(version)) {
        fail(`Tag ${JSON.stringify(inputTag)} is not an upstream release. Known versions: ${upstreamVersions.join(", ")}`);
    }
}
else {
    version = upstreamVersions.at(-1);
}
const tag = `${TAG_PREFIX}${version}`;

const missing = [];
for (const target of TARGETS) {
    if (!(await isPublished(target, version))) {
        missing.push(target);
    }
}
const needed = force || missing.length > 0;

const summary = [
    `Upstream release: \`${tag}\``,
    `Open VSX extension: \`${namespace}.${name}\``,
    missing.length
        ? `Not yet published for ${missing.length} of ${TARGETS.length} targets: ${missing.join(", ")}`
        : `Already published for all ${TARGETS.length} targets.`,
    needed ? (missing.length ? "Building." : "Building anyway (forced).") : "Nothing to do.",
];
console.log(summary.join("\n"));

if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\nversion=${version}\nneeded=${needed}\nmissing=${missing.join(" ")}\n`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.map(line => `- ${line}`).join("\n") + "\n");
}

/** Upstream extension versions, oldest first, from its release tags. */
function listUpstreamVersions() {
    const output = execFileSync("git", ["ls-remote", "--tags", "--refs", UPSTREAM_REPO_URL, `refs/tags/${TAG_PREFIX}*`], { encoding: "utf8" });
    const versions = [];
    for (const line of output.split("\n")) {
        const ref = line.split("\t")[1] ?? "";
        const match = /^refs\/tags\/vscode-typescript\/v(\d+\.\d+\.\d+)$/.exec(ref);
        if (match) {
            versions.push(match[1]);
        }
    }
    const parts = v => v.split(".").map(Number);
    return versions.sort((a, b) => {
        const [x, y] = [parts(a), parts(b)];
        return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    });
}

/** Whether Open VSX has this version for this target. Throws on anything but a clear yes or no. */
async function isPublished(target, version) {
    const url = `${registry}/api/${namespace}/${name}/${target}/${version}`;
    for (let attempt = 1; ; attempt++) {
        let status;
        try {
            const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
            status = response.status;
            if (status === 200) {
                const body = await response.json();
                return body.version === version && body.targetPlatform === target;
            }
            if (status === 404) {
                return false;
            }
        }
        catch (error) {
            status = error.message;
        }
        if (attempt === 3) {
            fail(`Could not tell whether ${target} ${version} is published: ${url} answered ${status}.`);
        }
        await new Promise(resolve => setTimeout(resolve, attempt * 5_000));
    }
}
