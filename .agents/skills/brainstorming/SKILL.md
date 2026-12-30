---
name: brainstorming
description: "Triggered before R2–R4 heavyweight features, design exploration, or behavioral changes: explores context, asks one clarifying question at a time, compares 2–3 options, validates design sections incrementally, and blocks coding until approved; defers output paths to domain skills when paired, or hands off to spec-plan (or superpowers:writing-plans) when standalone."
---

# `brainstorming` — Pre-Coding Design Exploration & Convergence

> **Open-Source Reuse Note**: In production workflows, you can install the upstream `brainstorming` skill directly from **`obra/superpowers`** instead of maintaining a local duplicate. This file provides a streamlined standalone reference within the companion kit.

<HARD-GATE>
For `R2–R4` heavyweight changes (new features, new screens, cross-stack contracts, database schemas, core state machines), never invoke implementation skills, create/edit production code, or scaffold modules until a design has been presented and explicitly approved by the developer. `R0/R1` lightweight single-module reversible tweaks (copy, minor styling, isolated fixes) bypass heavy design specs and proceed directly through automated completion gates.
</HARD-GATE>

> **Pairing with Domain Skills**: When combined with `product-design`, `ui-design-system`, or `architecture-design`, this skill governs the questioning cadence, 2–3 option trade-offs, and incremental sign-off; **final output paths and next-stage handoffs follow the active domain skill**.

## 1. Anti-Pattern: "This Is Too Simple to Need a Design"

Cross-module couplings, core state transitions, and contract changes often harbor the costliest hidden assumptions. Outside `R0/R1` lightweight tweaks, even a three-sentence design must be presented and approved before writing code.

## 2. Ordered Convergence Checklist (Do Not Skip Steps)

1. **Explore Context Read-Only**: Read existing files, docs, and recent commits first. If a request spans multiple independent subsystems, decompose it and focus on one subsystem at a time.
2. **Ask One Clarifying Question at a Time**: Clarify goals, constraints, and acceptance criteria incrementally—**at most one key question per message**, preferring multiple-choice options with a recommended default and rationale.
3. **Propose 2–3 Approaches with Trade-Offs**: Never pitch a single arbitrary solution. Compare 2–3 meaningfully distinct options, leading with your recommended approach and why.
4. **Present Design in Digestible Sections**: Cover architecture boundaries, components, data flow, error handling, and verification; confirm each section before advancing.
5. **Write Design Spec**: Once approved, save standalone specs to `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` and commit (or follow the paired domain skill's path).
6. **Spec Self-Review**: Scan for (1) placeholders (`TBD`/`TODO`/vague criteria), (2) internal contradictions, (3) overbroad scope, and (4) ambiguous interpretations; fix inline.
7. **User Review Gate**: Ask the developer to review the written spec file before proceeding; revise and re-check if changes are requested.
8. **Single Terminal Handoff**: Once the spec is approved, hand off strictly to **`spec-plan`** (or **`writing-plans`** when using `obra/superpowers`) to author the step-by-step implementation plan before writing any code.

## 3. Core Principles

- **One Question at a Time**: Never overwhelm a single turn with a questionnaire.
- **Multiple Choice Preferred**: Offer concrete options with a clear recommendation whenever possible.
- **YAGNI Ruthlessly**: Strip speculative complexity down to the minimum viable boundary.
- **Incremental Validation**: Align piece-by-piece before investing in full implementation.
