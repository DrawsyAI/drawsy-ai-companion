# Drawsy Companion

[![CI](https://github.com/DrawsyAI/drawsy-ai-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/DrawsyAI/drawsy-ai-companion/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40drawsy%2Fcompanion?label=npm)](https://www.npmjs.com/package/@drawsy/companion)
[![MIT License](https://img.shields.io/badge/license-MIT-685ED8.svg)](LICENSE)

Drawsy Companion is the local runtime that connects the Drawsy web client to local coding harnesses already installed on the user's device: Codex, OpenCode, Pi, Oh My Pi, Claude Code (ACP), Antigravity CLI, and DeepSeek Harness.

It is a bridge, not an AI engine, hosted backend, or cloud service. Companion keeps the local bridge available in the background, detects installed harnesses, starts a local session in the selected working directory when Drawsy requests one, and exposes the Drawsy MCP only to that session.

## Install

Requires Node.js 22 or later. Install [@drawsy/companion](https://www.npmjs.com/package/@drawsy/companion) with npm or Bun, then enable background startup:

```sh
npm install --global --ignore-scripts @drawsy/companion@latest
drawsy-companion setup
```

With Bun:

```sh
bun add --global --ignore-scripts @drawsy/companion@latest
drawsy-companion setup
```

To run in the current terminal with npx:

```sh
npx --yes --package @drawsy/companion@latest drawsy-companion serve
```

Keep that terminal open while using Drawsy. Use a global installation for startup at sign-in. With npm on Windows PowerShell, use `npm.cmd`, `npx.cmd`, and `drawsy-companion.cmd`.

See [installation and CLI commands](docs/cli-install.md) for status checks, updates, and removal.

In your canvas, open the **Drawsy AI** panel and select a local agent and folder if prompted. Companion connects the session to that folder. If no local agent is available, **Use Sparx** lets you work online.

**Connected** means a Drawsy client is subscribed to an authenticated local agent session. **Disconnected** appears when the last client leaves and a local agent is still available. Opening the panel again can reconnect using the saved folder.

The companion does not install, bundle, or authenticate any harness. It reports whether each executable is detected; that status does not prove that the harness can start or that its provider account is configured. Sessions run in the selected folder as their working directory and use the harness's native profile, tools, login, and permission behavior. Companion does not impose an additional filesystem jail. Harness availability and runtime support can differ by operating system; detection alone is not a runtime compatibility claim.

Companion discovers executables on its process `PATH` and the user's login-shell `PATH` where available. Override a path with `DRAWSY_CODEX_BIN`, `DRAWSY_OPENCODE_BIN`, `DRAWSY_PI_BIN`, `DRAWSY_OMP_BIN`, `DRAWSY_AGY_BIN`, `DRAWSY_CLAUDE_ACP_BIN`, or `DRAWSY_DEEPSEEK_BIN`. DeepSeek Harness is also checked in its standard macOS Applications locations. Discovery uses version probes for the versioned engines. The Claude ACP adapter is checked with --version and Antigravity with acp --help. Both adapters must be installed separately. The published MCP harness checks cover protocol integration; they do not establish OS-specific GUI/runtime compatibility.

Antigravity uses Google's [Antigravity CLI ACP server](https://antigravity.google/docs/cli/acp). Install an ACP-capable `agy`, then sign in through Antigravity. Claude uses the [Claude Agent ACP adapter](https://github.com/agentclientprotocol/claude-agent-acp). Install `@agentclientprotocol/claude-agent-acp` so `claude-agent-acp` is on PATH, and configure authentication through Claude. Set `DRAWSY_AGY_BIN` or `DRAWSY_CLAUDE_ACP_BIN` if needed to point Drawsy to an executable.

See [harness versions and updates](docs/harness-compatibility.md) for how Companion uses installed versions and how package updates reach users.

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

DeepSeek saves new messages locally and restores them when a conversation reopens. Older DeepSeek conversations without a saved transcript cannot display their previous messages.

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
- npm package publishing through GitHub Actions.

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
- `.github/workflows/npm-publish.yml` — package checks, tarball smoke tests, and npm publication.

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

Build and check the npm package locally:

```sh
corepack pnpm run check
node scripts/package-cli.mjs
node scripts/smoke-cli.mjs
```

The tarball is written to `release/cli/`. It contains the CLI, bridge, MCP, and bundled skills. It has no install hooks or Electron dependency.

After merging a version bump into `main`, run **Publish Companion CLI to npm** from the latest `main` commit. The workflow runs the checks and package smoke test, then publishes the tested tarball with provenance. Once the npm archive is publicly downloadable, it creates a matching GitHub Release with npm installation links. npm, npx, and Bun use this same package.

See the [release guide](.github/RELEASE_GUIDE.md) and [npm publishing setup](docs/npm-publishing.md).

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
