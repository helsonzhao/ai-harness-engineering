---
name: task-relay
description: "Triggered when executing staged tasks inside a change directory: dispatches fresh coding and independent review subagents via local file paths to keep coordinator context lean and enforces 3/5-round circuit breakers."
---

# Single-Task File Handoff, Independent Review & Circuit Breaker (`task-relay`)

The coordinator session must never hand-edit large blocks of business code or paste huge specs and diffs directly into chat messages. Execute each atomic task through five steps:

## 1. Issue a Single-Task Brief
- Record the task baseline commit hash: `BASE=$(git rev-parse HEAD)`.
- Extract strictly the current task requirements, writable path allowlist, and verbatim "Global Hard Constraints" from `plan.md` into `.harness/tmp/task-N-brief.md` (gitignored).

## 2. Dispatch a Fresh Coding Subagent by File Path Only
- Launch a zero-history coding subagent passing only the path to `task-N-brief.md`.
- The coding subagent implements via TDD within the writable path allowlist, commits cleanly, writes changed files and raw verification output to `.harness/tmp/task-N-report.md`, and returns a brief summary plus one of four standard statuses: `DONE`, `DONE_WITH_CONCERNS`, `NEEDS_CONTEXT`, or `BLOCKED`.
- On `NEEDS_CONTEXT`, the coordinator resolves against canonical docs, logs a `Decision:` entry in `progress.md`, and resumes.

## 3. Export the Full Commit-Range Diff (Never Use `HEAD~1`)
- Capture `HEAD=$(git rev-parse HEAD)` and export the full commit log, diffstat, and patch for `BASE..HEAD` into `.harness/tmp/review-N.diff` so multi-commit tasks never miss intermediate changes.

## 4. Neutral Independent Review & Incremental Re-Review
- Launch a zero-history review subagent with only the brief path, report path, `review-N.diff` path, and verbatim "Global Hard Constraints"—never inject leading hints such as "tests pass, please approve."
- Require two explicit sections: **Spec Compliance** and **Code & Test Quality**, categorizing findings by `Critical / Major / Minor` with `File:Line` and remediation.
- Fix only `Critical` and `Major` findings; subsequent re-reviews inspect only the incremental diff since the previous review checkpoint.

## 5. Stalled Escalation & Circuit Breaker
- **~3 Same-Model Stalls (Practical Threshold)**: Revert only the failed trial files with `git restore <trial-file-path>` (add `--staged --worktree` if staged against a clean checkpoint, and remove temporary trial files)—never blindly run `git restore .`. Switch to a stronger reasoning model or different coding agent in a fresh session and provide the ruled-out approaches.
- **~5 Cumulative Rounds**: If unresolved across escalation rounds, stop dispatching downstream tasks and hand ruled-out paths and disputed clauses to the architect/developer for human resolution.

> Tooling Note: This skill is a tool-agnostic file-handoff protocol; if your environment already includes `subagent-driven-development` from `obra/superpowers`, you can use its built-in dispatch and two-stage review workflow directly.
