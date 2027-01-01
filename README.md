# Drawsy Companion

[![CI](https://github.com/DrawsyAI/drawsy-ai-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/DrawsyAI/drawsy-ai-companion/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/DrawsyAI/drawsy-ai-companion?display_name=tag&sort=semver)](https://github.com/DrawsyAI/drawsy-ai-companion/releases/latest)
[![npm version](https://img.shields.io/npm/v/%40drawsy%2Fcompanion?label=npm)](https://www.npmjs.com/package/@drawsy/companion)
[![MIT License](https://img.shields.io/badge/license-MIT-685ED8.svg)](LICENSE)

Drawsy Companion is the local desktop runtime that connects the Drawsy web client to local coding harnesses already installed on the user's device: Codex, OpenCode, Pi, Oh My Pi, Claude Code (ACP), Antigravity CLI and DeepSeek Harness.

It is a bridge, not an AI engine, hosted backend, or cloud service. The desktop app keeps the local bridge available in the background, detects installed harnesses, starts a local session in the selected working directory when Drawsy requests one, and exposes the Drawsy MCP only to that session.

## Install from a terminal

Most people should install the desktop app. It does not need Node.js, npm, administrator access, or `sudo`:

macOS (Apple Silicon) or Linux (x64):

```sh
curl -fsSL https://raw.githubusercontent.com/DrawsyAI/drawsy-ai-companion/main/scripts/install.sh | sh
```

Windows (64-bit), in Command Prompt or PowerShell:

```cmd
winget install --id 9PD4MGJ9BW4F --source msstore
```

The Store app is also available at [apps.microsoft.com/detail/9PD4MGJ9BW4F](https://apps.microsoft.com/detail/9PD4MGJ9BW4F). macOS/Linux use the GitHub installer command above. For people who want terminal-only background controls, the public npm package [@drawsy/companion](https://www.npmjs.com/package/@drawsy/companion) is also available. It requires Node.js 22 or later; install with npm, pnpm, or Bun, then run `drawsy-companion setup`. That starts the local server and enables startup when you sign in. The CLI does not install a harness or change its login flow.

See [installation choices and CLI commands](docs/cli-install.md) for updates, background controls, and removal. Desktop app releases and npm package releases are separate GitHub workflows.

## Desktop downloads

macOS and Linux installers are published on the [GitHub Releases page](https://github.com/DrawsyAI/drawsy-ai-companion/releases/latest). The Windows Store version is on the [Microsoft Store](https://apps.microsoft.com/detail/9PD4MGJ9BW4F).

| Platform | Release artifacts |
| --- | --- |
| macOS | `.dmg`, `.zip` |
| Windows | Microsoft Store; unsigned `.exe` and `.zip` alternatives |
| Linux | `.AppImage`, `.deb` |

The GitHub Windows `.exe` and `.zip` are unsigned and may show a security warning. The Store version is the recommended Windows install.

Launch Drawsy AI Companion when you want to use local tools. Windows opens the status window on launch. On macOS and Linux, choose **Open status window** from the menu bar or tray. Companion listens only on loopback and does not start automatically when you sign in.

Choose **Open Drawsy AI** to open https://drawsyai.com in your browser. **7 local agents** shows the tools Companion can detect on this computer and setup guides for missing tools. If no local agent is detected, you can also choose **Use Sparx** to work online. After installation, choose **Check again** or **Refresh engine status** in the tray menu.

**Ready** means Companion found a local agent. **Connecting** appears when you open Drawsy AI from Companion. In your canvas, open the **Drawsy AI** panel and select a local agent and folder if prompted.

**Connected** means a Drawsy client is subscribed to an authenticated local agent session. **Disconnected** appears when the last client leaves and a local agent is still available. Opening the panel again can reconnect using the saved folder. Closing the Companion window keeps it running. Choose **Quit Drawsy Companion** from the tray or menu bar to stop local access.

The companion does not install, bundle, or authenticate any harness. It reports whether each executable is detected; that status does not prove that the harness can start or that its provider account is configured. Sessions run in the selected folder as their working directory and use the harness's native profile, tools, login, and permission behavior. Companion does not impose an additional filesystem jail. Harness availability and runtime support can differ by operating system; detection alone is not a runtime compatibility claim.

Companion discovers executables on its process `PATH` and the user's login-shell `PATH` where available. Override a path with `DRAWSY_CODEX_BIN`, `DRAWSY_OPENCODE_BIN`, `DRAWSY_PI_BIN`, `DRAWSY_OMP_BIN`, `DRAWSY_AGY_BIN`, `DRAWSY_CLAUDE_ACP_BIN`, or `DRAWSY_DEEPSEEK_BIN`. DeepSeek Harness is also checked in its standard macOS Applications locations. Discovery uses version probes for the versioned engines. The Claude ACP adapter is checked with --version and Antigravity with acp --help. Both adapters must be installed separately. The published MCP harness checks cover protocol integration; they do not establish OS-specific GUI/runtime compatibility.

Antigravity uses Google's [Antigravity CLI ACP server](https://antigravity.google/docs/cli/acp). Install an ACP-capable `agy`, then sign in through Antigravity. Claude uses the [Claude Agent ACP adapter](https://github.com/agentclientprotocol/claude-agent-acp). Install `@agentclientprotocol/claude-agent-acp` so `claude-agent-acp` is on PATH, and configure authentication through Claude. Set `DRAWSY_AGY_BIN` or `DRAWSY_CLAUDE_ACP_BIN` if needed to point Drawsy to an executable.

## Native canvas control

Harnesses receive Drawsy's native canvas control tools for local visual interaction and structured canvas tools through the session-scoped MCP. These tools are provided by the installed harness and active native profile; Companion does not bundle a separate browser runtime or supply provider credentials.

## Runtime contract

```mermaid
flowchart LR
  Web["Drawsy web client"] -->|"loopback HTTP"| Companion["Drawsy Companion"]
  Companion -->|"selected folder as cwd"| Harnesses["Codex · OpenCode · Pi · Oh My Pi · DeepSeek · Claude · Antigravity"]
  Companion -->|"stdio + session secret"| MCP["Drawsy MCP"]
  MCP -->|"authenticated loopback calls"| Companion
  Companion --> Folder["Local workspace"]
  Companion --> Preview["Session-local preview"]
```

The local path provides:

- installed Codex, OpenCode, Pi, Oh My Pi, Claude Code (ACP), Antigravity CLI and DeepSeek Harness detection through `GET /v1/engines`;
- an OS-selected folder as each harness session's working directory;
- surface-scoped canvas, presentation, image, context, and preview operations;
- local conversation state and session cleanup;
- a loopback-only bridge at `http://127.0.0.1:3031` by default; and
- a per-session stdio MCP process authenticated back to the bridge.

The MCP is not a public HTTP service. It is launched for a local agent session, receives the session-scoped environment, and can call only authenticated loopback routes. The bridge does not expose backend code, credentials, or a public MCP endpoint.

The default companion path is local-only: selected folders, agent sessions, previews, and local conversation state remain on the device. Connector/resource grants are short-lived values issued by the Drawsy backend for one turn; the companion does not persist them or ship provider credentials. Release builds route trusted local Drawsy origins to `http://127.0.0.1:3004` and trusted hosted Drawsy origins to the configured public backend. Set `DRAWSY_CONNECTOR_BACKEND_URL` to override that routing for another deployment. Unknown browser origins remain unable to use connector/resource execution.

### Fast diagrams

Turns may specify `generationMode: "fast"` or `"draw"`; older clients default to Draw. `GET /v1/engines` advertises supported modes for client compatibility. Fast Mode uses diagram code to create whole diagrams while normal canvas management remains available: raw edits can update or delete existing elements, connectors and labels can target existing elements, and image, capture, and preview workflows remain supported. The bridge marks raw edits for live existing-ID validation. Fast Mode remains active after a turn ends until the user starts a Draw turn. The bundled Fast skill is loaded without the Draw teaching-diagram skill. For new Fast diagrams, the browser insertion result (element IDs, count and bounds) is the final placement confirmation. The agent acknowledges success without a read-back, capture, layout inspection or visual polish. The renderer owns layout and visual quality; one focused retry is allowed only for an actionable conversion or insertion failure.

Mermaid input is limited to 256 KiB UTF-8 and requires an `operationId`; `replaceOperationId` replaces only a prior converter-created group. The canvas capability response describes the installed converter's editable families and image fallback. The bridge enforces mode restrictions on internal canvas requests, so suppressing tools in the interface is not the security boundary.

## Scope

### Included

- Electron tray/background application;
- local Codex, OpenCode, Pi, Oh My Pi, Claude Code (ACP), Antigravity CLI and DeepSeek Harness lifecycle;
- installed-engine detection;
- selected-folder working-directory selection and harness-native permission behavior;
- Drawsy bridge protocol and loopback authentication;
- surface-scoped Drawsy MCP;
- local canvas context, image transfer, conversation state, and live-preview handoff;
- cross-platform static checks and protocol tests; and
- GitHub Actions packaging for macOS, Windows, and Linux.

### Not included

- harness binaries, installers, or account authentication;
- Drawsy web client;
- hosted workspace copying or remote preview proxying;
- cloud backend and connector authorization services;
- deployment manifests and production credentials; or
- the historical standalone Excalidraw MCP demo/server.

The detailed boundary is documented in [`FEATURE-BOUNDARY.md`](FEATURE-BOUNDARY.md).

## Repository layout

- `src/app/main.ts` — Electron lifecycle, visible tray/menu-bar status, manual startup, and bridge ownership.
- `src/drawsy/bridge.ts` — loopback HTTP bridge, sessions, folder scope, context, previews, and local state.
- `src/drawsy/mcp.ts` — stdio Drawsy MCP entry point and tool surface.
- `src/drawsy/codex-app-server.ts` — Codex process and app-server protocol integration.
- `src/drawsy/opencode-app-server.ts` — OpenCode server integration using the installed native profile.
- `src/drawsy/*-binary.ts` — installed-engine resolution and version detection.
- `src/drawsy/*.test.ts` — protocol, security-boundary, context, and lifecycle tests.
- `.github/workflows/ci.yml` — static checks and tests on all three desktop operating systems.
- `.github/workflows/release.yml` — tagged cross-platform packaging and GitHub Release publication.

## Development

Requirements: Node.js `>=20.12` and pnpm `10.11.0` through Corepack.

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm run check
```

The local Electron app can be started with:

```bash
corepack pnpm run dev
```

The bridge and MCP entries are also available for protocol-level development:

```bash
corepack pnpm run start:bridge
corepack pnpm run start:mcp
```

`pnpm run check` compiles the bridge and runs the repository's static/unit protocol suite. It does not start the Drawsy web client, manage existing local servers, or perform browser automation.

## Packaging and releases

Build locally without publishing:

```bash
corepack pnpm run package
```

`package:dir` creates an unpacked platform application for local inspection. `package` creates the installer artifacts in `release/` and never publishes them.

Pushing a version tag matching `v*` starts the release workflow. The workflow:

1. installs from the frozen lockfile on Ubuntu, macOS, and Windows;
2. runs the complete static/test check on each runner;
3. builds the native installer artifacts;
4. generates `SHA256SUMS`; and
5. publishes the artifacts to the corresponding GitHub Release.

The release page is the end-user distribution surface: [Drawsy Companion Releases](https://github.com/DrawsyAI/drawsy-ai-companion/releases/latest).

The macOS release job signs the app with an Apple Developer ID Application certificate and submits the preserved signed app to Apple with an App Store Connect Team API key. It waits up to 20 minutes for the normal notarization path, then staples and validates Apple's ticket before creating the public DMG and ZIP. The credentials are supplied only through GitHub Actions secrets; no certificate, private key, or account credential is stored in this repository.

Configure these repository secrets before pushing a release tag:

- `MAC_CSC_LINK` — one-line base64 of the password-protected Developer ID `.p12` bundle.
- `MAC_CSC_KEY_PASSWORD` — the password protecting that `.p12` bundle.
- `APPLE_API_KEY_BASE64` — one-line base64 of the App Store Connect Team API `.p8` key.
- `APPLE_API_KEY_ID` — the 10-character Team API key ID.
- `APPLE_API_ISSUER` — the App Store Connect issuer UUID.
- `MAC_RECOVERY_ENCRYPTION_KEY` — a random high-entropy secret used only to encrypt resumable Mac release artifacts.

The workflow reconstructs the `.p8` only in the macOS runner’s temporary directory, passes its path to `notarytool`, and fails before packaging if any Mac signing secret is missing. Before waiting on Apple, it preserves the signed app and notarization metadata in an encrypted GitHub Actions recovery artifact; the plaintext app and credentials are not exposed through the public repository. If Apple holds a submission longer than the bounded wait, do not rerun the release and create a duplicate submission. After Apple reports `Accepted`, run **Finalize Delayed macOS Release** with the source release workflow run ID; it restores the exact signed app, staples and validates the ticket, packages the DMG and ZIP, and publishes the complete release. Windows `.exe`/`.zip` and Linux artifacts remain unsigned. The Store package is built separately and submitted through Partner Center.

The Store package workflow reads these repository variables with the identity values shown by Partner Center:

- `STORE_APPX_IDENTITY_NAME` — the Store package identity name.
- `STORE_APPX_PUBLISHER` — the exact Store publisher value.
- `STORE_APPX_PUBLISHER_DISPLAY_NAME` — the publisher display name shown by Partner Center.

These values are public package metadata, not signing credentials. Run **Build DrawsyAI Companion Store Package** from the current `main` branch to build only the Windows x64 package. It checks the package signature state and manifest name, identity, publisher, and version, then retains the `.appx` file as an Actions artifact for Partner Center upload. Microsoft handles package signing during Store certification. No Windows certificate or signing secret is required for Store distribution. The workflow does not submit the package to Partner Center.

See [`.github/RELEASE_GUIDE.md`](.github/RELEASE_GUIDE.md) for the release steps and which steps still need a maintainer.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the repository-specific change boundary, validation baseline, and pull-request requirements.

Contributions must keep the local bridge loopback-only, preserve selected-folder/session scoping, avoid adding hosted backend code or secrets, and include focused tests for observable protocol behavior. Security issues must follow [`SECURITY.md`](SECURITY.md), not a public issue.

## License

MIT. See [`LICENSE`](LICENSE).

**Oh My Pi attribution.** Companion's optional local word completion for other harnesses uses the Rust predictor from [Oh My Pi](https://github.com/can1357/oh-my-pi). Oh My Pi sessions use the installed harness's own autocomplete. See [third-party notices](THIRD_PARTY_NOTICES.md) for the pinned source, copyright, and bundled data provenance.

## Environment operation

See [ENVIRONMENT.md](ENVIRONMENT.md) for explicit modes, local configuration, production boundaries, and verification rules.

### Public canvas library

Canvas and presentation sessions expose `search_library`, `read_library_item`, and `insert_library_item` through the authenticated canvas bridge. Models can discover public packs, inspect items, and insert reusable native elements that can be connected to diagrams. `@Library` is available when the connected bridge advertises library support. Personal libraries are not exposed.
