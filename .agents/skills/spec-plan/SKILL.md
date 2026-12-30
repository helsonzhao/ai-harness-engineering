---
name: spec-plan
description: "Triggered before editing application code for multi-session features, module refactors, or cross-stack rule changes: scaffolds an isolated change directory, enforces static pre-flight conflict checks, runs pre-save plan self-checks, and manages post-merge archival."
---

# Isolated Change Directory & Static Pre-Flight Protocol (`spec-plan`)

Never scribble work-in-progress plans directly into live canonical docs (`docs/prd/`, `docs/trd/`). Manage every multi-session or cross-stack iteration inside an isolated directory `docs/changes/<id>/`:

## 1. Five Files in a Change Directory

Freeze files 1–4 before coding; maintain file 5 throughout execution:

1. `proposal.md`: Under 30 lines covering motivation, impacted modules, and explicit non-goals (untouchable modules).
2. `delta-spec.md`: List only `ADDED / MODIFIED / REMOVED` business rules with verifiable `WHEN / THEN` scenarios—never copy unchanged clauses.
3. `plan.md`: Must obey **three zero-loss cross-session handoff laws**: (1) **Zero-Context**—assume each task worker has zero prior chat history, so exact paths, constants, and verification commands must be self-contained; (2) **Explicit Interfaces (`Produces` / `Consumes`)**—each atomic task declares its writable path allowlist, exported function/type signatures, and exact upstream signatures consumed; (3) **Zero Placeholders**—never leave `TBD`/`TODO` or vague error-handling notes. Pin a top "Global Hard Constraints" block, and lift shared contract, schema, and root dependency edits into Stage 1 (serial) so Stage 2 parallel tracks have zero directory overlap.
4. `features.json` *(Optional High-Compliance Gate)*: For long multi-session or high-compliance tracks, extract acceptance items (`id / category / description / steps` plus sole mutable `"passes": false`) and lock via `node scripts/verify-features-lock.ts <dir> --lock` to emit `.features.sha256`. Lightweight iterations can rely directly on Markdown specs, `prd-acceptance`, and automated tests.
5. `progress.md` *(Execution Log)*: Keep under 30 lines; pin the bound `plan.md` path on line 1, append completed task commit ranges and round counts, and log single-line `Decision:` records (`decision + upstream spec clause + rework cost if wrong`).

## 2. Five Mandatory Static Conflict Pre-Checks (Before Task 1)

Record pass/fail results in `progress.md` before dispatching the first coding task:
1. **Cross-Task Interface Parity**: Exported names, parameter order, and return types match shared contracts verbatim.
2. **Writable Path Disjointness**: Stage 2 parallel tracks have an empty intersection of writable paths.
3. **Global Risk Guardrails**: Billing, security, and canonical invariants are pinned at the top of `plan.md`.
4. **Intra-Task Self-Consistency**: Unit test assertions do not contradict task implementation rules.
5. **Zero Placeholder Scan**: No `TBD`, `TODO`, `see earlier module`, or `handle errors appropriately` anywhere in the directory.

## 3. Three-Step Plan Self-Check (Before Saving `plan.md`)

1. **Delta-Spec Coverage**: Map every `ADDED / MODIFIED / REMOVED` clause and `WHEN / THEN` scenario in `delta-spec.md` to a concrete atomic task with zero gaps.
2. **Placeholder Re-Scan**: Re-check for vague wording or unfilled items and replace inline with exact definitions.
3. **Cross-Task Signature Alignment**: Verify upstream `Produces` and downstream `Consumes` match 100% on function names, parameter ordering, field names, types, and error codes.

## 4. Two-Way Calibration & Post-Merge Archival

- Minor edge ambiguity mid-execution: log a three-part `Decision:` entry in `progress.md` and proceed.
- Broken core assumption or contract flaw discovered during integration: pause downstream tasks, update `delta-spec.md` with architect approval, and re-run `--lock`.
- After all branches pass verification and merge into `main`: merge `delta-spec.md` changes back into canonical master/screen docs, stamp `Status: Archived` at the top of `proposal.md`, `delta-spec.md`, and `plan.md` (and `Status: Superseded` with a pointer to the current canonical doc on obsolete drafts), then move `docs/changes/<id>/` into `docs/changes/archive/` and keep `archive/` excluded from search and hygiene scans so future agents never read stale drafts.
