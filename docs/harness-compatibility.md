# Harness versions and updates

Companion uses coding harnesses installed on the user's computer. It does not install a particular harness version or require an exact release number. It does not download, upgrade, or downgrade harnesses.

## Older and newer versions

Companion checks whether an executable is present and can respond to its discovery probe. A detected version means the executable is available. It does not prove that every session operation will work.

An older release can work if it provides the commands and protocol that Companion uses. A newer release can work without a Companion update if those interfaces remain compatible. A breaking protocol change can require an adapter update. No version number alone guarantees compatibility.

Codex, OpenCode, Pi, and Oh My Pi discovery probes the user's PATH and login-shell PATH where available. If it finds several installations, it selects the highest reported version. An explicit `DRAWSY_*_BIN` setting selects that executable instead. DeepSeek, Claude ACP, and Antigravity use their own executable discovery paths.

Antigravity runs through `agy acp`. Claude runs through the separately installed Claude ACP adapter. Companion negotiates ACP protocol version 1 and reads the agent's advertised capabilities, including image input and session loading. ACP protocol version 1 is a protocol contract, not a pinned Antigravity or Claude release.

For Claude, Companion honors an explicit `CLAUDE_CODE_EXECUTABLE`. Otherwise it prefers the installed native Claude when it meets the installed adapter's declared `minimumClaudeCodeVersion`. If the native CLI is too old or its version cannot be checked, Companion leaves runtime selection to the adapter. That can use the adapter's bundled Claude and affect provider or login behavior. Older adapters without this metadata keep the native preference. An explicit override remains the user's choice and can produce an adapter compatibility error.

Companion obtains model choices and session controls from each harness where its protocol exposes them. Optional controls differ between harnesses and releases.

When Codex lacks an immediate settings-update method, Companion applies supported model, reasoning, speed, and mode selections on the next message in the same conversation. It does not replace the thread.

## Updating Companion

Maintainers merge changes and a new Companion version into `main`, then run **Publish Companion CLI to npm**. That workflow tests and publishes `@drawsy/companion` to the public npm registry. npm, npx, and Bun use that package.

A global installation stays on its installed version until the user updates it. Follow the [installation guide](cli-install.md#updates) to stop Companion, install the latest package, and enable startup again. Running the documented npx command selects `@latest` for that invocation.

## Updating a harness

Use that harness's own installer or update command. Companion does not manage its installation or sign-in.

After an update, start a new local session so Companion launches the updated executable. An already running harness process continues using the version it started with. If a `DRAWSY_*_BIN` override points to an older installation, update that setting or the selected installation.

## Verification

The protocol tests use controlled harness responses. Native Windows Codex CI checks an older baseline and npm's current `latest` release for session startup and Drawsy MCP connectivity. The baseline version in CI is a test fixture, not a runtime restriction.

These checks do not prove compatibility with every historical or future harness release. Report a failed operation with the harness name, installed version, Companion version, and error message. Never include provider credentials or session secrets.
