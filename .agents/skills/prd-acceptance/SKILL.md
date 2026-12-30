---
name: prd-acceptance
description: "Triggered after coding and unit tests finish for a screen or full-stack requirement and before reporting completion: executes the 4-point logic robustness audit, 4-zone viewport File:Line inspection, independent read-only adversarial diff review, and 4 anti-blindspot test checks."
---

# `prd-acceptance` — Screen Acceptance & Independent Adversarial Review

<HARD-GATE>
Never declare a screen or requirement complete until static gates pass with zero violations, all four viewport zones are verified with `File:Line` evidence, and every `Critical / Must-Fix` issue from the independent read-only adversarial review is fixed and re-verified.
</HARD-GATE>

## 1. Role Perspective

Break the confirmation bias of "coding and self-approving in the same chat." First inspect the implementation across two-dimensional visual zones with line-level evidence, then hand off to a zero-history read-only reviewer for adversarial diff review before surfacing risks to the developer.

## 2. Standard Acceptance Procedure

### Step 1: Pre-Flight Static Gates & 4-Point Logic Robustness Audit
Confirm `typecheck`, `lint`, `check:arch` (or `check:architecture`), and `check:i18n` all exit `0`, then inspect four high-frequency defect classes line by line:
1. **Null & Undefined Guards**: External objects and array accesses use optional chaining (`?.`) or safe defaults (`??`).
2. **Explicit Error Handling**: Async requests and storage writes catch errors explicitly and restore state cleanly—never empty `catch` blocks that swallow failures silently.
3. **Double-Tap Locks & Stale Callback Discard**: Submit/publish buttons bind synchronous re-entry locks (`disabled={isSubmitting}`); leaving a screen or switching accounts aborts in-flight requests and drops stale callbacks via an account epoch token (`ownerEpoch`).
4. **Complete Edge Fallbacks**: Empty data, long localized strings, offline networks, and denied OS permissions all degrade cleanly with clear user guidance.

### Step 2: 4-Zone Viewport Source Audit (No Verbal Claims—Cite `File:Line`)
Code is structured by functions while screens are experienced spatially. Audit top-to-bottom along eye-scan order (mobile portrait 4 zones; desktop web top bar, sidebar, main workspace, bottom bar/drawers):
1. **Zone 1 · Top Navigation & Safe Area**: Back/close hit targets are `>= 44×44pt`, titles guard against overflow truncation, and destructive/edit actions enforce ownership guards (`isOwner`).
2. **Zone 2 · Hero Visual & Core State Area**: Hero aspect ratios are locked against distortion; loading, empty, error, and ready states are complete; zero unauthorized state screens exist.
3. **Zone 3 · Content Lists & Cards**: Verify rendered fields, canonical normalizers, `t()` i18n wrapping, and flexible height (`minHeight`) to prevent long-copy clipping.
4. **Zone 4 · Bottom Action Bar, Drawers & Modals**: Primary actions bind double-tap locks, bottom safe-area inset padding has a non-zero floor, and modal dismissal/keyboard avoidance preserve underlying layout.

### Step 3: Independent Read-Only Subagent Adversarial Diff Review
1. **Strict Read-Only Isolation**: Spawn a zero-history subagent restricted to read-only tools (no file writes or mutating shell commands), supplying only the screen PRD, screen TRD, and current `git diff`.
2. **Adversarial Posture**: Assume the code will break in production; actively hunt for async races, cross-account data bleed, horizontal privilege escalation (IDOR), missed PRD requirements, and resource leaks.
3. **Structured Findings & Resolution**: Every issue must state **trigger condition, exact `File:Line`, and severity (`Critical / Must-Fix` vs. `Advisory`)**. Apply developer-approved minimal fixes in the main session, then **re-run all verification gates after the final file edit**.

### Step 4: Four Anti-Blindspot Checks Before Human QA Handoff
1. **Non-Default Test Fixtures**: Cover non-default locales, non-default categories, and boundary inputs so default fallback values in business code cannot mask broken parameter wiring.
2. **Fresh-Install Cold Exploration**: Test from cleared storage, signed-out state, and denied permissions across core entrypoints to verify zero blank screens and zero deadlocks.
3. **Verify Rendered Pixels for Share Cards & Destructive Dialogs**: Inspect actual rendered visuals for exported specimen/share cards and irreversible confirmation modals (catching font fallback, long-label overflow, or z-index clipping) instead of asserting raw strings alone.
4. **Post-Acceptance First-Time-User Subtraction Pass**: Once functionality passes, walk through the flow as a brand-new user to strip redundant success toasts, duplicate copy, and distracting secondary chrome.

## 3. Output Standard

Emit a concise structured acceptance report containing:
1. Findings intercepted and resolved during the zoned self-audit and independent adversarial review (with `File:Line`);
2. 4-zone viewport verification checklist (`4/4 PASS` with `File:Line` pointers);
3. Fresh exit-code summary of static gates and regression tests re-run after the final edit.

## 4. Prohibitions

1. **No Vague Verbal Sign-Off**: Never reply "checked against PRD, looks good" without `File:Line` coordinates.
2. **No Edits by the Blind Reviewer**: Keep read-only auditing physically separate from code editing.
3. **No Sweeping Critical Findings Under the Rug**: Never ship with an unresolved `Critical / Must-Fix` finding unless explicitly waived by the developer.

> **Progressive Disclosure**: Domain-specific compliance checklists, accessibility audits, or browser viewport scripts belong in `references/` under this directory; review dispatch/response workflows can also pair directly with `requesting-code-review` and `receiving-code-review` from `obra/superpowers`.
