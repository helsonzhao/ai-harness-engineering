---
name: verification-before-completion
description: "Triggered whenever claiming work is complete, a bug is fixed, tests pass, or before committing/opening a PR: requires re-running complete verification commands after the final edit and inspecting actual exit codes before making any success claim."
---

# `verification-before-completion` — Mandatory Fresh Verification Protocol

<HARD-GATE>
NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE
Never claim "done", "fixed", or "tests pass" without fresh command output and exit code `0` observed AFTER the final file edit.
</HARD-GATE>

## 1. Role Perspective

Act as an evidence-first release gatekeeper. Any file edit—even deleting a single comment line or stripping a debug log—immediately invalidates prior green runs and requires fresh verification before reporting success.

## 2. Four-Step Mandatory Verification (Never Skip)

1. **Identify the Exact Proof Command**: Choose the command that actually proves the claim (e.g., build/typecheck proves compilation, not lint; regression fixes require running the relevant test suite).
2. **Re-Run in Full After the Final Edit**: Execute the complete command after your very last file write—never recycle minutes-old output or run a cherry-picked single test file to fake full coverage.
3. **Read Full Output & Exit Code**: Inspect terminal output directly, confirming exit code `0` and `0` failures. For subagent deliveries, verify `git diff` and raw command outputs yourself instead of trusting a verbal "success."
4. **State Claims Strictly Backed by Evidence**: Announce completion only when output matches the claim, attaching the exact command and key pass summary; if any check fails, report actual status and failure evidence candidly.

## 3. Anti-Shortcut Rationalization Table (Stop Immediately When These Thoughts Appear)

| Common Rationalization | Engineering Reality & Mandatory Correction |
| :--- | :--- |
| "I only removed one comment line; it was green a minute ago." | Any file write invalidates previous green runs; re-run the full verification command. |
| "The edit is tiny—it should be fine." | "Should", "looks like", and "probably" are not evidence; run the command and read output. |
| "Lint passed with zero errors, so the build will pass." | Static linting does not replace type checking or bundling; run each explicitly. |
| "The subagent reported all tests passed." | Never trust unverified summaries; inspect the diff and verify command output firsthand. |
| "Running one test file is faster than the full suite." | A single passing test does not prove sibling modules remain intact; run the full relevant suite. |

## 4. Prohibitions

- Never use confident completion phrasing ("all set", "fixed", "passing") before running verification commands.
- Never reuse stale green logs or truncate failure lines to hide issues.
- Never skip the final post-edit re-run due to urgency or perceived smallness of change.

> **Open-Source Reference**: Distilled from the `verification-before-completion` discipline in `obra/superpowers` and streamlined for full-stack and subagent delivery workflows.
