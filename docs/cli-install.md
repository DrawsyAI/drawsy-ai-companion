# Install Drawsy Companion

Drawsy Companion connects Drawsy to coding harnesses already installed on your computer. It requires Node.js 22 or later, including when installed with Bun.

## npm

```sh
npm install --global --ignore-scripts @drawsy/companion@latest
drawsy-companion setup
```

On Windows PowerShell:

```powershell
npm.cmd install --global --ignore-scripts @drawsy/companion@latest
if ($LASTEXITCODE -eq 0) { drawsy-companion.cmd setup }
```

`setup` starts Companion in the background and enables startup when you sign in. Linux startup requires a working systemd user session.

## npx

Run Companion in the current terminal:

```sh
npx --yes --package @drawsy/companion@latest drawsy-companion serve
```

On Windows PowerShell, use `npx.cmd` in place of `npx`. Keep the terminal open while using Drawsy. Press Ctrl+C to stop it.

Use a global npm or Bun installation for startup at sign-in. npx runs its cached package, whose files can disappear when the cache is cleared.

## Bun

```sh
bun add --global --ignore-scripts @drawsy/companion@latest
drawsy-companion setup
```

On Windows PowerShell, run `drawsy-companion setup` after installation succeeds. Make sure Bun's global binary directory is on your `PATH`.

## Controls

```sh
drawsy-companion status
drawsy-companion logs
drawsy-companion start
drawsy-companion stop
drawsy-companion autostart disable
```

With npm on Windows PowerShell, use `drawsy-companion.cmd`. Companion will not stop or replace another process using its local connection. If another Companion is running, quit it before starting this one.

After setup, run `drawsy-companion status` to check the connection and startup registration. Open [Drawsy](https://drawsyai.com), sign in, open a canvas, and start AI chat.

Companion does not install, update, or sign in to coding harnesses. Keep using their existing installation and login flows. Harness detection does not prove a provider account or session is ready.

## Updates

Disable startup and stop Companion before installing an update. Then run setup again:

```sh
drawsy-companion autostart disable
drawsy-companion stop
npm install --global --ignore-scripts @drawsy/companion@latest
drawsy-companion setup
```

For Bun, replace the install command with `bun add --global --ignore-scripts @drawsy/companion@latest`. Check that each command succeeds before continuing. Running the npx command again selects the latest package.

Harnesses update through their own installers. See [harness versions and updates](https://github.com/DrawsyAI/drawsy-ai-companion/blob/main/docs/harness-compatibility.md).

## Uninstall

```sh
drawsy-companion autostart disable
drawsy-companion stop
npm uninstall --global @drawsy/companion
```

For Bun, use `bun remove --global @drawsy/companion` as the last command.

## Package source

npm, npx, and Bun use the same public [@drawsy/companion package](https://www.npmjs.com/package/@drawsy/companion). The package contains the CLI, bridge, MCP, and bundled skills. It excludes Electron, build dependencies, personal configuration, and credentials. The repository's **Publish Companion CLI to npm** workflow builds, tests, and publishes it from `main`.
