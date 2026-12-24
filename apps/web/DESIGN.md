# Shared Soundz Musical Consult — Design System (`DESIGN.md`)

## Visual Direction

**Calm Conservatory Editorial.** Rooted in archival sheet music, ebony concert instruments, spruce soundboards, and antique brass hardware. The same restrained palette, typographic scale, hairline dividers, and accessible form language govern every surface — public marketing pages, student studio (`/account`), and operations dashboard (`/admin`).

## Color Tokens (`src/styles/studio.css`)

| Role | Token | Value | Usage |
|---|---|---|---|
| Canvas | `--canvas` | `#f8f8f6` | Primary page background (archival alabaster paper) |
| Surface | `--surface` | `#ffffff` | Folio cards, tables, modals, form containers |
| Subtle Surface | `--surface-subtle` | `#efefeb` | Tab tracks, hover fills, skeletons, disabled inputs |
| Dark Stage | `--stage` | `#141413` | Concert stage panels, checkout rails, student hero, instrument decks |
| Dark Elevated | `--stage-elevated` | `#1e1d1b` | Secondary panels on dark stages (never decorative frosted glass) |
| Primary Ink | `--ink` | `#141413` | Primary copy & headings (>16:1 on `--canvas`) |
| Secondary Ink | `--ink-2` | `#3a3935` | Supporting body text (>10:1 on `--canvas`) |
| Muted Ink | `--ink-muted` | `#5c5a54` | Metadata, captions, placeholders (>6.5:1 on `--canvas`) |
| Primary Accent | `--accent` / `--accent-hover` | `#234d3e` / `#1a3b2f` | Primary CTAs, active confirmations, focus rings (Conservatory Spruce) |
| Accent Tint | `--accent-soft` | `#e9f0ed` | Selected states, inspection callouts |
| Warm Accent | `--brass` / `--brass-soft` | `#8c6230` / `#f5efe6` | Editorial labels, category accents (5.2:1 on `--canvas`) |
| Dark-Stage Highlight | `--champagne` | `#e6d5bc` | Primary CTA & highlights on `--stage` dark panels |
| Status: OK | `--status-ok` / `--status-ok-soft` | `#1f5c47` / `#e8f3ee` | Paid, confirmed, active, verified |
| Status: Warn | `--status-warn` / `--status-warn-soft` | `#8a5a18` / `#f8f1e3` | Pending, awaiting payment, low stock |
| Status: Danger | `--status-danger` / `--status-danger-soft` | `#a62c22` / `#faeae8` | Errors, failed payments, destructive confirm |
| Hairlines | `--line` / `--line-strong` / `--line-dark` | `rgba(20,20,19,0.12)` / `0.24` / `rgba(248,248,246,0.15)` | Structural borders and row dividers |

**Rule:** Always reference semantic CSS variables rather than hardcoded hex values.

## Typography

- **Editorial Serif (`--font-serif` / `.font-editorial`):** `Newsreader Variable` (`letter-spacing: -0.02em`, `font-optical-sizing: auto`) for page `<h1>` titles, section `<h2>` headings, and programme/instrument titles.
- **UI & Body Sans (`--font-sans`):** `DM Sans Variable` for navigation, paragraphs (`65ch` measure), forms, and tables.
- **Data & Timecode Mono (`--font-mono` / `.font-data`):** `IBM Plex Mono` with `font-variant-numeric: tabular-nums`, reserved strictly for prices, references, durations, bar counters, and timestamps — never as decorative uppercase eyebrows.
- **Hierarchy:** One `<h1>` per active view, always visually larger than `<h2>` section headings; never place `<h2>` before `<h1>`.

## Primitives & Interaction Standards

- **Routing (`AppLink`):** All internal routes use semantic `<a href>` elements so native browser navigation (Cmd/Ctrl+click, open-in-new-tab, screen-reader link lists) works everywhere.
- **Forms (`.conservatory-input`):** One input and focus style across all public, account, and admin forms. Uses `outline: 2px solid transparent` transitioning to `2px solid var(--accent)` on `:focus-visible` (preserves Windows High Contrast / `forced-colors`). File inputs use `sr-only` inside a `focus-within` container — never `display: none`.
- **Destructive Actions (`ConfirmDeleteButton`):** Explicit two-step inline confirmation (`Delete` → `Confirm` / `Cancel`, Escape to cancel) rather than press-and-hold gestures.
- **Live Status Mutations (`SafeStatusSelect`):** Admin table status/assignment selects require an explicit `Save` / `Cancel` click once modified to prevent accidental live updates.
- **Dialogs & Sheets (`SlideOverSheet` / `useFocusTrap`):** Trap keyboard Tab focus, close on Escape, and restore focus to the invoking control on close.
- **Media (`ConservatoryImage`):** Local `/images/*.jpg` assets pair with `.webp` siblings served via `<picture>`, defaulting to `loading="lazy"` and `decoding="async"` (`loading="eager"` reserved for LCP heroes).
- **Motion:** Respects `prefers-reduced-motion` via `<MotionConfig reducedMotion="user">`, CSS media queries, and reduced-motion checks on JS smooth scrolling and canvas rendering. No `filter: blur()` transitions on UI elements.
