---
name: sync-upstream
description: "Triggered before editing any application source file whenever a request alters existing business rules, UI interactions, API fields, database schemas, or corrects unauthorized AI scope creep."
---

# `sync-upstream` — Upstream Single-Source Synchronization Protocol

When receiving a rule tweak, interaction change, or schema/field adjustment, **hold off editing `apps/` or `src/` source code** until the authoritative upstream source of truth is updated first:

1. **Business Rule or State-Machine Changes**: Update the target screen PRD (`docs/prd/`) and screen TRD (`docs/trd/`) state transitions and error fallbacks first; if global invariants change, update the `00` master doc as well.
2. **UI Layout, Color Token, or Localized Copy Changes**: Sync the corresponding `#screen-XX` anchor (or per-screen canvas module) in the interactive HTML canvas, refresh the shared theme/locale bundle, and update `docs/design/` when global tokens change.
3. **Cross-Stack Field or Database Schema Changes**: Update the screen TRD, shared API contracts (`packages/contracts/`), and schema manifest (`manifest.ts` or migrations) first, and scrub deprecated field names from linked docs.
4. **Correcting Unauthorized AI Scope Creep**: Revert unauthorized edits with `git restore <file-path>` first, then record the prohibition in `AGENTS.md`, `ARCHITECTURE.md`, or the target screen PRD's Ban List to prevent recurrence at the source.

## Execution Discipline & "Zero Half-Updated Docs" Rule
- **List Impacted Sources First**: Output a concise 3–5 line upstream sync checklist before writing; finish updating upstream docs and contracts before editing business code and tests.
- **Zero Half-Updated Docs**: Whenever updating a screen PRD or TRD, verify the entire document all the way through its bottom Acceptance Criteria checklist (route table, UI zones, state rules, error fallbacks, and acceptance checkboxes aligned together) so old terminology never lingers at the bottom.
- **Closing Hygiene Check**: Run `npm run check:hygiene` before completion to verify zero broken source paths or relative Markdown links.
