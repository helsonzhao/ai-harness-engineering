---
name: ui-design-system
description: "Triggered when exploring visual direction from scratch, generating code-backed interactive HTML design canvases, backfilling screen PRDs, or extracting strongly typed theme tokens: applies a senior visual/UX designer lens following 'lock the first hero style baseline, then scale site-wide'."
---

# `ui-design-system` — Visual & Interaction Designer Domain Protocol

<HARD-GATE>
Never batch-generate full multi-screen canvases or write frontend business UI code until the developer explicitly selects and approves the first core hero style baseline page.
</HARD-GATE>

> **Coordination with `brainstorming`**: Use `brainstorming` for clarifying visual tone, lighting environments, and banned visual patterns one question at a time. **This skill owns visual/interaction quality standards, interactive HTML canvases, typed theme token extraction, and PRD backfilling.**

## 1. Role Perspective

Act as a senior mobile and web visual/interaction designer. Establish a restrained, intentional aesthetic with explicit visual anti-patterns (rejecting cheap gradients and generic templates) while balancing cross-screen ergonomics and long-term maintainability.

## 2. Visual & Interaction Quality Standards

### Step 1: Lock Color Proportions, Native Boundaries & Clean Canvas Rules
1. **Color Ratio**: Apply the 60% primary surface / 30% secondary container & typography hierarchy / 10% brand accent split, supporting both Light and Dark themes natively.
2. **Native Boundaries & Dual Viewport Rulers**: Reference regular layout proportions at `390×844 pt` (Android `360×800 dp`) and run extreme small-screen / multilingual anti-truncation checks at `375×667`. Use fluid responsive layouts and never draw fake `9:41` OS status bars or fake home indicator pills.
3. **Modal, Drawer & Chevron Grammar**: Irreversible destructive actions use centered confirmation dialogs; lightweight inputs or supplementary notes use bottom half-sheets; right-pointing `>` chevrons are reserved strictly for rows pushing a new child screen (never for inline chip toggles or delete buttons). Never invent unapproved loading screens or error popups.

### Step 2: Lock the First Hero Style Baseline
- Read the primary screen PRD draft and confirmed visual tone, then generate **2–3 distinct HTML layout and aesthetic candidates** (e.g., two-column card grid, immersive visual feed, compact specimen index) with trade-off notes for side-by-side browser review and sign-off.

### Step 3: Scale the Interactive Canvas & Backfill Screen PRDs
1. **Pin Global CSS Tokens at the Top**: Once the hero baseline is approved, lock color, typography scale, spacing, and radius tokens (e.g., `:root` variables) for site-wide consumption with zero scattered literals.
2. **Scale Canvas Structure with App Size**: Start with a single `#screen-XX` sectioned HTML file (with zoom and light/dark toggles) for ~10 screens; split smoothly into a thin host shell plus per-screen canvas modules as drawers and locales expand; use one-file-per-screen with multi-breakpoint toggles for large desktop/web apps.
3. **Backfill PRDs Against Real Controls**: After the full canvas is approved, inspect every screen's top bar, hero area, lists/forms, and bottom action bar, backfilling tap feedback, expanded states, disabled conditions, and all four states (loading, empty, error, ready) into the corresponding screen PRD.

### Step 4: Extract Typed Theme Tokens & Static Gates
1. Document global visual variables in `docs/design/design-system.md` and map them 1:1 into strongly typed client tokens (`tokens.ts`, `theme.css`, or `tailwind.config.ts`).
2. Mount frontend token rules via `.agents/rules/ui-tokens.md` (`paths` globs) and enforce hardcoded-color blocking with static gates (`npm run check:ui-tokens` or `npm run check:gates`; extend with spacing rules as needed).
3. Export a shared canvas asset bundle directly from client `tokens.ts` and `locales/*.json`, attaching `data-i18n` keys onto canvas nodes so interactive prototypes never drift from production code.

## 3. Deliverable Standard

- Required outputs: 2–3 hero style candidates -> approved interactive HTML canvas (covering all 4 UI states) -> backfilled "Confirmed Baseline" screen PRDs -> `docs/design/design-system.md` and typed theme token files.

## 4. Prohibitions

1. **Never Stuff Raw Hex Codes into `AGENTS.md`**: Keep hex values, bar heights, and radii inside `docs/design/` and path-scoped frontend rules so the <=100-line root `AGENTS.md` stays clean.
2. **Never Invent Unauthorized Error Screens or Modals**: When no dedicated failure screen is designed, log technical faults and return smoothly to a ready state via the state machine instead of fabricating popups.
3. **Never Substitute Static Screenshots for Code-Backed Baselines**: Do not force downstream coding sessions to guess pixel dimensions from static PNGs.

> **Progressive Disclosure**: Move multi-platform breakpoint tables, component inventories, or motion curves into `references/` (200–300 lines per file) to keep `SKILL.md` concise (recommended <= 500 lines).
