# Shared Soundz Musical Consult — Design System (`DESIGN.md`)

## Visual Direction

**Cut paper.** Torn, layered coloured paper in pear yellow, blue, coral, sugar blue and ink, with rounded lettering. Every page opens on a torn colour field and uses torn sheets for the thing that matters most (a price, the next lesson, a teacher). Forms, tables and records sit on plain `.card` paper so they stay calm.

## Files

| File | Holds |
|---|---|
| `src/styles/studio.css` | Site-wide tokens, buttons, inputs and the lesson timetable |
| `src/styles/home.css` | Homepage only, scoped under `.home` with its own tokens |
| `src/styles/paper.css` | Shared paper parts for every other page: `.phero`, `.paper`, `.pband`, `.torn`, `.pick`, `.card`, `.fold` and the `.tone-*` colours |
| `src/components/Paper.tsx` | `PageHero`, `Collage` and `LoadError` |
| `src/styles/torn.css` | Generated torn outlines (`--t*`, `--b*`, `--s*`, `--p*`) and paper textures |
| `src/lib/schedule.ts` | Lesson days, start times and time-zone wording |

## Color Tokens (`src/styles/studio.css`)

| Role | Token | Usage |
|---|---|---|
| Paper | `--canvas`, `--surface`, `--surface-subtle` | Page, cards, hover fills and empty timetable slots |
| Ink | `--stage`, `--ink`, `--ink-2`, `--ink-muted` | Dark panels, footer, text |
| Pear | `--pear`, `--champagne` | Header, homepage hero, highlights and buttons on dark panels |
| Blue | `--accent`, `--accent-hover`, `--accent-soft`, `--brass` | Links, focus rings, selected states, small labels |
| Coral | `--coral` | Chosen lesson slots and the next piano key |
| Sugar | `--sugar` | Second sheet colour, slot hover |
| Status | `--status-ok`, `--status-warn`, `--status-danger` and `-soft` pairs | Paid, pending, errors |

**Rule:** Always reference semantic CSS variables rather than literal colours.

## Typography

- **One family:** `Gabarito Variable` for headings, body and figures. `.font-editorial` sets heading weight; `.font-data` sets tabular figures.
- **Naira:** Gabarito has no ₦, so that one character falls back to `Archivo Variable`. Keep Archivo second in `--font-sans`.
- **Hierarchy:** One `<h1>` per active view, always visually larger than `<h2>` section headings; never place `<h2>` before `<h1>`.

## Primitives & Interaction Standards

- **Routing (`AppLink`):** All internal routes use semantic `<a href>` elements so native browser navigation (Cmd/Ctrl+click, open-in-new-tab, screen-reader link lists) works everywhere.
- **Forms (`.conservatory-input`):** One input and focus style across all public, account, and admin forms. Uses `outline: 2px solid transparent` transitioning to `2px solid var(--accent)` on `:focus-visible` (preserves Windows High Contrast / `forced-colors`). File inputs use `sr-only` inside a `focus-within` container — never `display: none`.
- **Destructive Actions (`ConfirmDeleteButton`):** Explicit two-step inline confirmation (`Delete` → `Confirm` / `Cancel`, Escape to cancel) rather than press-and-hold gestures.
- **Live Status Mutations (`SafeStatusSelect`):** Admin table status/assignment selects require an explicit `Save` / `Cancel` click once modified to prevent accidental live updates.
- **Dialogs & Sheets (`SlideOverSheet` / `useFocusTrap`):** Trap keyboard Tab focus, close on Escape, and restore focus to the invoking control on close.
- **Media (`ConservatoryImage`):** Local `/images/*.jpg` assets pair with `.webp` siblings served via `<picture>`, defaulting to `loading="lazy"` and `decoding="async"` (`loading="eager"` reserved for LCP heroes).
- **Motion:** Respects `prefers-reduced-motion` via `<MotionConfig reducedMotion="user">`, CSS media queries, and reduced-motion checks on JS smooth scrolling and canvas rendering. No `filter: blur()` transitions on UI elements.
