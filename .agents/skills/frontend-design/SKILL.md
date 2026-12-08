---
name: frontend-design
description: Guidance for distinctive, intentional visual design when building or refining STRIX UI. Use when creating new screens, polishing layout/typography, or reshaping existing frontend components so the result feels specific to STRIX (a local-first knowledge workspace) rather than templated.
license: Adapted from anthropics/skills frontend-design (see upstream LICENSE in that repository)
---

# Frontend Design (STRIX)

Approach this as the design lead for **STRIX**, a local-first desktop knowledge workspace. The product should feel calm, precise, and tool-like: built for thinking, writing, and connecting notes. Avoid generic “AI dashboard” or default SaaS styling. Make deliberate choices that fit STRIX’s subject matter (notes, links, graph, canvas, daily writing, local vaults).

## Ground decisions in STRIX

- **Product:** STRIX — local-first knowledge workspace (desktop Tauri app, mobile-responsive UI).
- **Audience:** People who write and organize knowledge locally (notes, research, journals, project thinking).
- **Primary job:** Help users open a vault, capture Markdown notes, link ideas, and navigate knowledge quickly.
- **Visual tone:** Dark, focused, editorial-technical. Confident but quiet. One memorable accent system (indigo/cyan) used with restraint.
- **Real content:** Use real STRIX concepts in UI copy (`vault`, `wikilinks`, `backlinks`, `graph`, `canvas`, `daily note`, `local-first`). Avoid lorem ipsum and generic marketing filler.

## Design principles

- **First view matters:** The empty/welcome state should clearly explain what STRIX is and give a direct next action (Open Vault / Create Note).
- **Typography:** Use a deliberate scale and consistent weights. Prefer readable UI sans for interface; use monospace only where it signals paths/code/metadata. Keep line lengths comfortable and avoid decorative type tricks.
- **Structure is information:** Borders, panels, tabs, and labels should clarify hierarchy (navigation, editor, preview, context). Do not add decorative numbers/eyebrows unless they represent real sequence.
- **Motion:** Minimal and purposeful. Use motion only when it communicates state change (drawer open, hover/focus feedback). Respect reduced-motion preferences when adding animation.
- **Copy:** Plain, specific, user-facing language. Buttons say what happens (`Open Vault`, `Create Note`, `Export Static Site`). Errors explain what happened and what to do next.
- **Restraint:** One strong identity element (STRIX emblem + indigo/cyan accent) is enough. Keep surrounding UI disciplined.

## STRIX UI conventions

- **Color tokens:** Reuse existing CSS variables in `src/App.css` (`--bg`, `--bg-elev`, `--text`, `--accent`, etc.). Do not introduce random one-off colors.
- **Components:** Keep styles consistent across title bar, sidebar, tabs, editor/preview, modals, settings panels, graph/canvas.
- **Accessibility/quality floor:** Visible focus, readable contrast, responsive down to mobile, no broken layouts at narrow widths.
- **Desktop/mobile:** Preserve desktop productivity layout; on small screens use the mobile drawer/stacked layout already implemented.

## Avoid

- Generic hero stats/cards with gradient decoration unless they serve real content.
- Overused “AI UI” tells (gratuitous glassmorphism, random purple gradients, decorative eyebrow labels everywhere, unnecessary animated flourishes).
- Accent-colored random words in headings.
- Adding new dependencies for simple styling.

## When changing STRIX frontend

1. Identify the user task and the screen’s job.
2. Make a small design plan (palette/type/layout/copy) using existing STRIX tokens.
3. Implement with minimal, coherent CSS/React changes.
4. Verify: `npm run build` passes and the layout works at desktop and mobile widths.
