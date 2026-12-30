---
name: scientific-debugging
description: "Triggered before any further business-code edits when encountering unresolved test failures, production errors, cross-layer data anomalies, or intermittent async races: enforces a 4-step evidence-based workflow (baseline revert, log root-cause proof, failing repro test, single-hypothesis minimal fix) with stalled-attempt circuit breakers."
---

# `scientific-debugging` — Four-Step Evidence-Based Debugging & Circuit Breakers

<HARD-GATE>
NO FIXES WITHOUT ROOT CAUSE INVESTIGATION FIRST
Never modify a single line of business logic, state assignment, or UI styling before capturing objective runtime log evidence AND observing a minimal automated reproduction test fail (RED) for the exact expected reason.
</HARD-GATE>

## 1. Role Perspective

Act as a fault-isolation specialist practicing falsifiable root-cause analysis. Triage complexity first: single-function typos with a clear stack trace can be fixed directly with a unit test; any bug spanning multiple layers, async races, or device permissions/hardware must follow the four-step protocol below.

## 2. Anti-Shortcut Rationalization Table (Stop Immediately When These Thoughts Appear)

| Common Rationalization | Engineering Reality & Mandatory Correction |
| :--- | :--- |
| "The cause is obvious—no need for all 4 steps." | Overconfidence causes wrong-layer fixes; genuinely simple bugs take only minutes through all 4 steps. |
| "Let me try a quick patch first, then check logs if it fails." | Blind first edits corrupt the failure scene and state; collect log proof before touching business code. |
| "Changing timeout, reset, and force-refresh together will surely fix it." | Bundled edits hide which change worked and leave two latent bugs; test strictly one hypothesis per cycle. |
| "It worked when I clicked it in the simulator; skip the automated test." | Manual clicks only prove one run; without a red-to-green automated test, the fix is incomplete. |
| "Almost there—let me try one more local tweak." | Repeated stalls mean the mental model is wrong; revert cleanly and escalate model/session or refactor architecture. |

## 3. Standard Four-Step Debugging Flow (Never Skip or Reorder)

### Step 1: Revert Trial Edits & Freeze Business Code
- Revert only failed trial edits using `git restore <trial-file-path>` (add `--staged --worktree` only if trial edits were staged against a clean checkpoint, and remove temporary trial files while checking `git status`). Never blindly reset unrelated uncommitted work. Freeze all business-code edits until root cause is proved and the failing test exists.

### Step 2: Read-Only Cross-Layer Probes & Differential Diagnosis
- Inspect existing structured logs first. If insufficient, insert paired read-only `logger.debug` probes prefixed with `[Diag]` at suspected layer boundaries logging inputs and outputs.
- Run `npm run logs:query -- --module=<Module> --trace=<TraceId>` (or your cloud/client platform log CLI) to extract a compact `+Δms` timeline, compare against a working sibling module in the repo, and isolate the single physical root cause.

### Step 3: Write a Failing Reproduction Test (RED)
- Author a minimal automated reproduction test targeting the proved root cause. Execute it and verify firsthand that it fails reliably on the exact expected assertion (never skip observing RED).

### Step 4: Single-Hypothesis Minimal Fix, Probe Cleanup & Fresh Re-Run (GREEN)
- Unfreeze code edits and apply the minimal root-cause fix for your single hypothesis; verify the reproduction test turns GREEN.
- Remove every temporary `[Diag]` probe. **Enforce fresh verification**: removing probes is a file edit that invalidates earlier green runs—re-run the full gate suite (typecheck, lint, unit/sim tests, arch, hygiene) after cleanup and confirm exit code `0`.

## 4. Stalled-Attempt Circuit Breakers (~3 Same-Model Stalls -> Escalate; ~5 Cumulative Rounds -> Halt)

1. **Shallow Stall (1–2 failed single-hypothesis attempts)**: Immediately revert trial files via `git restore <trial-file-path>` instead of stacking patches on polluted code; return to Step 2 with finer boundary probes.
2. **~3 Consecutive Stalls on the Same Model (Practical Threshold)**: Revert to clean baseline, summarize objective symptoms, timeline logs, and ruled-out hypotheses, then **switch to a different coding agent or stronger reasoning model in a fresh session**.
3. **~5 Cumulative Rounds Without Convergence or Structural Fault**: Stop local patching and escalate ruled-out paths to the architect/developer. If logs expose structural fragility (e.g., scattered booleans managing complex async states), return to design and refactor into an explicit union state machine.

## 5. Output Standard & Prohibitions

- **Required Report**: Structured Steps 1–4 report containing root-cause log excerpt, red-to-green test path, count of cleaned `[Diag]` probes, and fresh exit-code summary after the final edit.
- **Forbidden**: Blind edits without logs; bundling multiple hypotheses; committing leftover `[Diag]` probes; reusing pre-cleanup green test output.

> **Progressive Disclosure**: Move platform-specific native crash symbolication commands or log query recipes into `references/`; general debugging workflows can also use `systematic-debugging` from `obra/superpowers`.
