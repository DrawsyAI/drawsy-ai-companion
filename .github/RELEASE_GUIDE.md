# Release guide

Publish `@drawsy/companion` to npm. npm, npx, and Bun use the same package.

## Prepare

1. Merge the release changes into `main` through a pull request.
2. Bump `package.json` to an unpublished version. The pnpm lockfile does not record the root version, so update it only when dependencies change.
3. Run the checks and test the installable tarball:

```sh
corepack pnpm run check
node scripts/package-cli.mjs
node scripts/smoke-cli.mjs --bun
```

These checks require Node.js 22 or later and Bun. The package requires Node.js 22 or later. Confirm the installation commands in [cli-install.md](../docs/cli-install.md) match the release. Do not move existing version tags or replace published versions. Use a new version for a correction.

## Publish

Run `pnpm run release` with GitHub CLI installed and signed in, or run **Publish Companion CLI to npm** from the latest `main` commit with `auth_method` set to `trusted`.

The workflow checks its source commit, runs the build and tests, packages the CLI, and smoke-tests the tarball. A separate job downloads that exact tarball, verifies its checksum, and publishes it to npm with OIDC authentication and provenance. An already published version is skipped. This workflow runs independently and publishes only the npm package.

See [npm publishing](../docs/npm-publishing.md) for trusted publisher setup and the bootstrap path.

## Verify

Confirm the new version is public:

```sh
npm view @drawsy/companion version
npx --yes --package @drawsy/companion@latest drawsy-companion help
```

Test a global installation with npm and Bun using the commands in [cli-install.md](../docs/cli-install.md). Check `drawsy-companion status` after setup. Report the published version, workflow run, and checks actually completed. Close an issue only when its fix is merged and verified.
