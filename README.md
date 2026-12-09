# STRIX

**STRIX** is a local-first desktop knowledge workspace (Obsidian-like) built with **Tauri (Rust) + React + TypeScript**.

It focuses on fast local Markdown note-taking with knowledge-graph features, while keeping data in a vault folder you control.

![STRIX logo](src/assets/strix-logo.png)

## Highlights

- **Desktop app (Tauri/Rust):** native Windows desktop shell
- **Local-first vault:** open a real folder on disk and work with `.md` files
- **CodeMirror 6 editor (v3):** markdown syntax highlighting, live preview toggle, `[[wikilink]]` / `#tag` / `/` slash completion, find-in-note, tab indent
- **Interactive graph (v3):** force-directed layout with pan, zoom, fit, node search and orphan filtering
- **Knowledge linking:** `[[wikilinks]]`, backlinks, `#tags`, outline
- **Navigation:** fuzzy command palette (`Ctrl+K` / `Ctrl+P`) with full keyboard control
- **Views & tools:** graph view, canvas (`.canvas`) editor, daily notes, templates, bookmarks
- **Productivity UX:** dark/light theme, settings, keyboard shortcuts, responsive/mobile layout
- **Plugin API v2 (v3):** validated manifests, capability gating, ES-module loading, commands and events
- **Sync/Publish/Collab:** optional self-hosted server with token auth, conflict-aware pulls and path validation
- **PWA (v3):** installable web build with an offline service-worker shell

## What's new in v3 (0.3.0)

- Replaced the textarea with a lazy-loaded CodeMirror 6 editor (wikilink/tag/slash completion, search, history).
- Replaced the decorative graph with a real force simulation: drag to pan, scroll to zoom, filter, reheat, click to open.
- Command palette now fuzzy-matches notes and commands and supports ↑/↓/Enter.
- Split presentation into `src/components/*` (`GraphView`, `EditorPane`, `CodeEditor`, `CommandPalette`, `FileTree`, `Constellation`, `Sky`, `PointerFX`, `Intro`).
- Added a canvas atmosphere engine: parallax star field with depth/twinkle, occasional shooting stars, drifting aurora bands, grain, vignette and a one-time ignition intro.
- Added pointer-reactive polish: a cursor comet, per-panel spotlights, button/card sheens, animated tab indicators, nav rails, palette stagger and pulsing status.
- Added pure-logic modules for graph, fuzzy matching, plugins and sync, covered by 26 Vitest tests (`npm test`).
- Hardened the sync/collab server: shared-token auth, vault/path validation, body limits, atomic snapshots, CORS allow-list.
- Pulls now detect conflicts instead of silently overwriting local notes; pushes/pulls can send a bearer token.
- Plugins use a validated manifest (`apiVersion: 2`) with explicit capabilities: `notes:read`, `notes:write`, `commands`, `ui`.
- Added a web app manifest and service worker for install/offline.
- Version bumped to `0.3.0` across `package.json`, `tauri.conf.json` and `Cargo.toml`.

## Motion & atmosphere

- The background is a GPU-friendly canvas star field (`src/components/Sky.tsx`) layered under CSS aurora bands, grain and a vignette. Stars parallax with the pointer, twinkle at different depths and occasionally streak as shooting stars.
- `PointerFX` adds a soft cursor comet and writes per-panel spotlight coordinates directly to CSS variables, so pointer movement never re-renders React.
- A short one-per-session ignition intro plays on launch. It never blocks input and is skipped entirely under `prefers-reduced-motion`.
- Micro-interactions use a small easing system (`--ease-enter`, `--ease-exit`, `--ease-pop`): sheen sweeps on buttons, a sliding tab underline, an active nav rail, staggered cards and palette rows, and breathing constellation cores.
- All decorative animation is disabled by the global `prefers-reduced-motion` rule; the star field falls back to a single static frame.

## Safety / privacy

- **No API keys or secrets are included** in this repo.
- **No telemetry is built in** by the app code.
- Notes stay in your local vault folder unless you explicitly use the optional sync/collab server.
- The sync/collab server binds to `127.0.0.1` by default, validates vault/file paths, and supports a shared `STRIX_SYNC_TOKEN`. Add TLS and per-user auth before exposing it beyond localhost.

See [SECURITY.md](SECURITY.md) for details.

## Project structure

```text
.
├─ src/                 # React + TypeScript UI
├─ src-tauri/           # Tauri/Rust desktop backend
├─ server/              # Optional local sync/collaboration server (prototype)
├─ public/              # Static assets
└─ README.md
```

## Getting started

### Prerequisites

- Node.js 18+ (Node 20+ recommended)
- Rust toolchain (`rustc`, `cargo`)
- Tauri prerequisites for Windows (WebView2 / Visual Studio Build Tools as required by Tauri)

### Install

```bash
npm install
```

### Run (desktop dev)

```bash
npm run tauri dev
```

### Build frontend

```bash
npm run build
```

### Test and type-check

```bash
npm test          # Vitest (graph, fuzzy, sync, plugins)
npm run typecheck # strict tsc --noEmit
```

### Build desktop bundles

```bash
npm run tauri build
```

Build artifacts are generated under `src-tauri/target/release/`.

## Optional local server (sync/collab)

The app includes UI panels for Sync/Publish/Collaboration. Sync/Collab can use the included local server:

```bash
cd server
npm install
npm start
```

Set a shared token before using it on anything but a trusted local machine:

```bash
# PowerShell
$env:STRIX_SYNC_TOKEN = "change-me"
npm start
```

Then paste the same token into **Settings → Sync → Access token** in STRIX.

Default endpoints:
- `POST http://localhost:8787/sync/push`
- `GET  http://localhost:8787/sync/pull?vault=NAME`
- `GET  http://localhost:8787/sync/status?vault=NAME`
- `WS   ws://localhost:8787/collab`

Server environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8787` | HTTP/WS port |
| `HOST` | `127.0.0.1` | Bind address |
| `STRIX_SYNC_TOKEN` | empty | Shared bearer token; when set, required for sync and collab |
| `STRIX_ALLOWED_ORIGIN` | `*` | CORS origin allow-list (single origin) |
| `STRIX_MAX_BODY` | `20971520` | Max push payload in bytes |

Pulls are conflict-aware: files whose local content differs from the server are reported as conflicts and left untouched rather than overwritten.

## Plugin system (v2)

STRIX loads local plugins from:

```text
<vault>/.strix/plugins/<plugin>/
  manifest.json
  main.js
```

Example `manifest.json`:

```json
{
  "id": "sample-plugin",
  "name": "Sample",
  "version": "1.0.0",
  "entry": "main.js",
  "apiVersion": 2,
  "enabled": true,
  "capabilities": ["notes:read", "commands", "ui"]
}
```

`main.js` is loaded as an ES module and may export `activate(api)` / `deactivate()`:

```js
export function activate(api) {
  api.notify(`Notes: ${api.listNotes().length}`);
  api.registerCommand('sample.hello', 'Sample: say hello', () => api.notify('Hello'));
}
export function deactivate() {}
```

API v2 (capability-gated):
- `api.notify(message)`
- `api.listNotes()` / `api.getActiveNote()` (`notes:read`)
- `api.insertText(text)` (`notes:write`)
- `api.registerCommand(id, title, run)` (`commands`)
- `api.on('save' | 'open', handler)` returns an unsubscribe function

Manifests are validated (safe id, entry path inside the plugin folder, capability de-duplication). Plugins are still trusted local code — only load vaults you trust. Not compatible with Obsidian's plugin API.

## PWA / web build

`npm run build` also emits `public/manifest.webmanifest` and `public/sw.js`. Serve `dist/` over HTTPS (or localhost) to install STRIX as a standalone web app and cache the shell for offline use. Vault access still requires the Tauri desktop build.

## Mobile version

- **UI:** The app includes a mobile-responsive layout (small-screen navigation, stacked editor/preview). This improves usability on mobile-sized screens.
- **Native mobile (Tauri):** Android/iOS scaffolding is supported by Tauri, but native mobile builds require platform toolchains.
  - **Android:** install Android Studio + SDK/NDK + platform-tools, set `ANDROID_HOME`/`NDK_HOME`, add Rust targets, then run:
    ```bash
    rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
    npm run tauri android init
    npm run tauri android dev
    ```
  - **iOS:** requires macOS + Xcode (`npm run tauri ios init`).
- **Current status:** Native mobile package was **not built in this environment** because Android SDK/NDK are not configured here (and iOS requires macOS). Desktop Windows release is available.

## Scope notes

This project implements core Obsidian-like features in a practical MVP scope:

- **Included:** local vault, markdown editing, links/backlinks/tags/search, graph, canvas, daily notes/templates, bookmarks, local publish export, prototype plugin loader, prototype sync/collab.
- **Not a 1:1 replacement for:** Obsidian Sync/Publish hosted services, full Obsidian plugin ecosystem compatibility, or production-grade real-time collaboration.

## License

MIT — see [LICENSE](LICENSE).
