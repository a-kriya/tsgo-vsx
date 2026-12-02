# tsgo-vsx

An unofficial build of Microsoft's **TypeScript 7** editor extension for [Open VSX](https://open-vsx.org), published as [`kriya.tsgo`](https://open-vsx.org/extension/kriya/tsgo).

The official extension (`TypeScriptTeam.native-preview`) is only on the Visual Studio Marketplace, and Microsoft [does not plan](https://github.com/microsoft/typescript-go/issues/1243) to publish it to Open VSX. That leaves VSCodium, Cursor, Windsurf and other editors that use Open VSX without it. This repository rebuilds each upstream release from source and publishes it there automatically.

This project is not affiliated with, endorsed by or supported by Microsoft. TypeScript is a trademark of Microsoft Corporation.

## Install

Search for `kriya.tsgo` in your editor's extension view, or install it from the [Open VSX page](https://open-vsx.org/extension/kriya/tsgo). It needs an editor based on VS Code 1.126 or later.

Then turn it on with the command **TypeScript: Enable TypeScript 7**, or in your settings:

```jsonc
{
    "js/ts.experimental.useTsgo": true
}
```

You only need this for editor features (errors, completions, go-to-definition). On the command line, `npm install -D typescript` already gives you TypeScript 7.

## How it differs from the official extension

| | Official | This build |
| --- | --- | --- |
| Extension ID | `TypeScriptTeam.native-preview` | `kriya.tsgo` |
| Telemetry to Microsoft | Yes | Removed |
| Microsoft's experimentation service | Yes | Removed |
| Compiler | `typescript` from npm | The same npm package, unmodified |
| Version numbers | `1.0.2`, … | Same as upstream |

Everything else is upstream's code, unchanged. Settings and commands keep their upstream names, so configuration carries over.

Nightly compilers are not covered. The official extension can pick them up from a companion extension, `TypeScriptTeam.vscode-typescript-nightly`, which is not on Open VSX. This build uses the compiler bundled with each release; to use another one, point `js/ts.tsdk.path` at a `typescript` package in your project.

The extension ID has to differ: the `TypeScriptTeam` namespace on Open VSX can only be claimed by Microsoft, and `TypeScriptTeam.native-preview` is on Open VSX's list of blocked extension IDs, so editors that honor the list remove anything installed under it.

Because telemetry is removed, Microsoft receives no crash reports from this build. Report problems with the build itself (installing, a missing version or platform) [here](https://github.com/a-kriya/tsgo-vsx/issues). Bugs in TypeScript's behavior belong [upstream](https://github.com/microsoft/TypeScript/issues); say that you are on an unofficial build when you report one.

## How it works

[`.github/workflows/publish.yml`](.github/workflows/publish.yml) runs daily:

1. **Check.** [`scripts/check.mjs`](scripts/check.mjs) finds the newest `vscode-typescript/vX.Y.Z` tag in [microsoft/TypeScript](https://github.com/microsoft/TypeScript) and asks Open VSX whether all nine platform builds of that version exist. If they do, the run ends.
2. **Build.** The workflow checks out upstream at that tag, and [`scripts/prepare.mjs`](scripts/prepare.mjs) rewrites the extension ID, adds the license field Open VSX requires, and swaps the two reporting libraries for the no-op stubs in [`scripts/stubs/`](scripts/stubs). Upstream's own release task then packages the extension, downloading the compiler binaries named in upstream's lockfile from npm and checking their hashes.
3. **Verify.** [`scripts/verify-vsix.mjs`](scripts/verify-vsix.mjs) fails the build unless every package has the right ID, version, platform and license, and no JavaScript in it contains a telemetry key or a Microsoft telemetry endpoint. If upstream changes how telemetry is wired, nothing is published until the scripts are updated.
4. **Publish.** All nine packages are uploaded with [`ovsx`](https://www.npmjs.com/package/ovsx). Versions already on Open VSX are skipped, so a run can be repeated safely.

The build job runs upstream's scripts, so it has no secrets and no publishing rights. Only the publish job can publish.

Nothing is downloaded from the Visual Studio Marketplace, whose terms do not allow its packages to be used in other products. The extension source and the `typescript` npm package are both Apache-2.0.

## Maintaining

### Running the workflow by hand

The workflow needs no attention in normal use. To run it yourself, **Actions → Publish to Open VSX → Run workflow** takes three optional inputs:

- `tag`: build a specific upstream tag, such as `vscode-typescript/v1.0.1`, instead of the newest.
- `dry_run`: build and verify, attach the packages to the run as an artifact, and publish nothing.
- `force`: build even if the version is already fully published. Publishing then skips every file; useful for testing the pipeline.

### Building locally

Needs Node 24 or later, git and `unzip`.

```sh
export OVSX_NAMESPACE=kriya OVSX_NAME=tsgo GITHUB_REPOSITORY=a-kriya/tsgo-vsx

git clone --depth 1 --branch vscode-typescript/v1.0.2 https://github.com/microsoft/TypeScript upstream
(cd upstream && npm ci)
node scripts/prepare.mjs upstream/packages/vscode-typescript
(cd upstream && npx hereby vscode-typescript:release --forRelease --vscodeTypescriptRelease)
node scripts/verify-vsix.mjs upstream/built/vsix 1.0.2
```

The packages land in `upstream/built/vsix/`, one per platform. Install the one for your machine with **Extensions: Install from VSIX…**.

### Publishing credentials

The publish job supports two ways of authenticating to Open VSX and picks one by itself:

- **Trusted publishing**, when no `OVSX_PAT` secret is set. Open VSX verifies the workflow through GitHub's OIDC identity, so no credential is stored in the repository. This is the intended steady state.
- **An access token**, when the Actions secret `OVSX_PAT` is set. Open VSX only registers a trusted publisher for an extension that already exists, so the very first release has to be published this way.

To publish a fork under your own extension ID:

1. Set `OVSX_NAMESPACE` and `OVSX_NAME` at the top of the workflow to a namespace you own on Open VSX. An extension ID cannot be renamed once published.
2. Create an access token at <https://open-vsx.org/user-settings/tokens>, add it as the Actions secret `OVSX_PAT`, and run the workflow once.
3. At <https://open-vsx.org/user-settings/trusted-publishers>, register a trusted publisher for the new extension: GitHub Actions, your repository's owner and name, workflow `publish.yml`, no environment. This needs owner rights on the namespace.
4. Delete the `OVSX_PAT` secret and revoke the token.

See Open VSX's [trusted publishing documentation](https://github.com/eclipse-openvsx/openvsx/wiki/Trusted-Publishing) for details.

### Limits

- **Published versions are permanent.** Open VSX never lets a version be replaced. A packaging mistake in a release can only be fixed in the next upstream version.
- **Upstream build changes stop the pipeline.** If upstream renames its release task or moves its telemetry code, the build job fails and nothing is published until the scripts here are updated.
- **Scheduled runs can be paused by GitHub.** GitHub pauses scheduled workflows in repositories with no activity for 60 days. The `keepalive` job re-enables the workflow on every scheduled run, which is meant to prevent that. If scheduled runs ever stop, re-enable the workflow on the Actions page.

## License

The scripts in this repository are licensed under [Apache-2.0](LICENSE), the same license as the upstream source they build.
