# STRIX

**STRIX** is a local-first desktop knowledge workspace (Obsidian-like) built with **Tauri (Rust) + React + TypeScript**.

It focuses on fast local Markdown note-taking with knowledge-graph features, while keeping data in a vault folder you control.

![STRIX logo](src/assets/strix-logo.png)

## Highlights

- **Desktop app (Tauri/Rust):** native Windows desktop shell
- **Local-first vault:** open a real folder on disk and work with `.md` files
- **Markdown workflow:** editor + live preview, autosave
- **Knowledge linking:** `[[wikilinks]]`, backlinks, `#tags`, outline
- **Navigation:** global search and command palette (`Ctrl+P`)
- **Views & tools:** graph view, canvas (`.canvas`) editor, daily notes, templates, bookmarks
- **Productivity UX:** dark/light theme, settings, keyboard shortcuts
- **Extensibility (prototype):** local plugin loader (`.strix/plugins`)
- **Sync/Publish/Collab (prototype):** optional self-hosted server included in `server/`

## Safety / privacy

- **No API keys or secrets are included** in this repo.
- **No telemetry is built in** by the app code.
- Notes stay in your local vault folder unless you explicitly use the optional sync/collab server.
- The sync/collab server is a **local/self-hosted prototype** (no auth/TLS by default). Run it only on trusted networks.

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

### Build desktop bundles

```bash
npm run tauri build
```

Build artifacts are generated under `src-tauri/target/release/`.

## Optional local server (sync/collab prototype)

The app includes UI panels for Sync/Publish/Collaboration. Sync/Collab can use the included local server:

```bash
cd server
npm install
npm start
```

Default endpoints:
- `POST http://localhost:8787/sync/push`
- `GET  http://localhost:8787/sync/pull?vault=NAME`
- `WS   ws://localhost:8787/collab`

> Prototype only: add authentication, TLS, validation, and proper conflict handling before exposing beyond localhost.

## Plugin system (prototype)

STRIX can load local plugins from:

```text
<vault>/.strix/plugins/<plugin>/
  manifest.json
  main.js
```

`main.js` may export/define `activate(strix)` and use a small STRIX API:
- `strix.notify(message)`
- `strix.listNotes()`
- `strix.getActiveNote()`

This is **not** compatible with Obsidian's plugin API.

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
