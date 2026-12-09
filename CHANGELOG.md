# Changelog

All notable changes to STRIX are documented here.

## [0.3.0] - 2026-12-09

### Added

- **CodeMirror 6 editor**: lazy-loaded markdown editor with syntax highlighting, find-in-note, history, tab indent, `Ctrl+S`, and `[[wikilink]]` / `#tag` / `/` slash completion.
- **Interactive graph**: force-directed layout with pan, wheel zoom, fit, node filtering, orphan hiding, reheat, hover focus and click-to-open.
- **Fuzzy command palette**: ranked note and command search with full `↑`/`↓`/`Enter` keyboard control.
- **Atmosphere engine**: canvas star field with pointer parallax, depth twinkle, hero glows and shooting stars; drifting aurora bands, grain, vignette and a one-time ignition intro.
- **Pointer FX**: cursor comet and per-panel spotlight driven by CSS variables without React re-renders.
- **Motion system**: shared easing tokens, button/card sheens, animated tab underline, nav rail, staggered cards and palette rows, constellation orbits and breathing core, pulsing status dot.
- **Motion v2**: canvas sky with nebula clouds, multi-depth parallax stars with bokeh, drifting star lanes and warp bursts; pointer trail + click shockwaves; `strix:burst` / `strix:warp` / `strix:pulse` / `strix:typing` FX events; flowing graph edges with halos; circular theme wipe; staggered content reveals; click snap (~0.1s) and motion speed tokens (`instant` / `fast` / `cinematic`).
- **Motion settings**: in-app motion preference (`system` | `full` | `reduced`) applied pre-paint via `html[data-motion]`, motion speed, UI scale (`compact` / `default` / `large` / `4k`), editor font size, star density, glass/solid panels, pointer FX toggle, intro animation toggle, effect test/replay controls.
- **Plugin API v2**: validated manifests (`apiVersion: 2`), capability gating (`notes:read`, `notes:write`, `commands`, `ui`), ES-module loading, plugin commands and save/open events.
- **Conflict-aware sync pulls** plus bearer-token support in the client.
- **PWA shell**: web app manifest, install metadata and an offline service worker.
- **Test suite**: 26 Vitest tests for `fuzzy`, `graph`, `sync` and `plugins`, plus `typecheck` and `test` scripts.

### Changed

- Presentation split into `src/components/*` (`GraphView`, `EditorPane`, `CodeEditor`, `CommandPalette`, `FileTree`, `Constellation`, `Sky`, `PointerFX`, `Intro`).
- Default writing mode is editor-first (`showPreview: false`).
- Version bumped to `0.3.0` in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
- README updated with v3 features, motion notes, sync server variables and the plugin API.

### Security

- Sync/collab server hardened: shared `STRIX_SYNC_TOKEN` bearer auth, vault-name and relative-path validation, body size limits, atomic snapshot writes, CORS allow-list, localhost binding by default, and token checks on WebSocket connections.
- Plugin manifests reject unsafe ids and entry paths that escape the plugin folder.

### Accessibility

- Every decorative animation is disabled under `prefers-reduced-motion`; the star field renders one static frame and the intro is skipped.
- The in-app Motion setting overrides the OS preference (`system` | `full` | `reduced`) and writes to `html[data-motion]` before first paint.
