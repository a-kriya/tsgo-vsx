// Shared constants and helpers for the build scripts. No dependencies.

/** VS Code target platforms upstream ships a VSIX for. */
export const TARGETS = [
    "win32-x64",
    "win32-arm64",
    "linux-x64",
    "linux-arm64",
    "linux-armhf",
    "darwin-x64",
    "darwin-arm64",
    "alpine-x64",
    "alpine-arm64",
];

export const UPSTREAM_REPO_URL = "https://github.com/microsoft/TypeScript";
export const TAG_PREFIX = "vscode-typescript/v";

/** Reads a required environment variable, or exits with a clear message. */
export function requireEnv(name) {
    const value = process.env[name];
    if (!value) {
        fail(`Environment variable ${name} is required.`);
    }
    return value;
}

/** URL of the repository that builds this extension, from GITHUB_REPOSITORY (owner/repo). */
export function repoUrl() {
    return `${process.env.GITHUB_SERVER_URL || "https://github.com"}/${requireEnv("GITHUB_REPOSITORY")}`;
}

/** Prints an error (as a GitHub Actions annotation when in CI) and exits. */
export function fail(message) {
    console.error(process.env.GITHUB_ACTIONS ? `::error::${message}` : `error: ${message}`);
    process.exit(1);
}

export function warn(message) {
    console.warn(process.env.GITHUB_ACTIONS ? `::warning::${message}` : `warning: ${message}`);
}
