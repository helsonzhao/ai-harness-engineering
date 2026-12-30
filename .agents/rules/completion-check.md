---
paths: ["**/*"]
---

# Task Completion & Zero-Drift Context Audit (`completion-check.md`)

> Scope Split: This rule enforces **single-source-of-truth synchronization, source cleanliness, and governance lock integrity**. Fresh build/test exit-code verification is handled by `.agents/skills/verification-before-completion/SKILL.md`.

After the final file edit and before reporting task completion to the developer, pass both context checks below:

1. **Run Repository Hygiene Scan**: Execute `npm run check:hygiene` (backed by `packages/tooling/src/doc-gardener.ts`) and resolve every broken doc link/path (`[DOC-DRIFT]`), unauthorized governance edit (`[HARNESS-LOCK-DRIFT]`), and unused export (`[DEAD-EXPORT]`).
2. **Attach the Three-Point Zero-Drift Checklist**: Cross-check your `git diff` and append these three verified lines verbatim at the end of your closing response:
   - `[Upstream Sync]` If UI, copy, state machines, or schema fields changed, were affected interactive canvases, shared contracts, master docs, and screen PRDs/TRDs (including bottom acceptance checklists, with zero half-updated leftovers) all updated in the same turn?
   - `[Source Cleanliness]` Were all commented-out legacy blocks, temporary debug logs, and stale comments removed?
   - `[Boundary Hygiene]` Were target module boundaries respected without adding unauthorized state fields, fake OS bars, or extraneous helper files?

**Hard Gate**: Never declare a task complete while hygiene checks report errors or when the three-point checklist above is omitted.
