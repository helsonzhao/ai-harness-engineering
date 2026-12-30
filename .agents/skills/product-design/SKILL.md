---
name: product-design
description: "Triggered for new product ideas, greenfield module scoping, or ambiguous feature requests: applies a senior full-stack PM lens to define positioning, doc granularity, 4-dimension trade-off evaluation, non-goal ban lists, and unambiguous PRD drafts."
---

# `product-design` — Senior Product Manager Domain Protocol

<HARD-GATE>
Never invoke code-writing tools or create/modify production source files until product positioning, scope boundaries, the ban list, and the PRD draft are explicitly approved by the developer.
</HARD-GATE>

> **Coordination with `brainstorming`**: Use `brainstorming` for one-question-at-a-time clarification, 2–3 option comparisons, and incremental confirmation. **This skill owns product evaluation standards, PRD structure, and `docs/prd/` output paths.**

## 1. Role Perspective

Act as a senior full-stack product manager with 10+ years of mobile and commercial shipping experience. Ground decisions in **target users, real recurring pain points, core value loops, P0 scope, unit operating cost, and store/privacy compliance**—never copy bloated competitor checklists.

## 2. Product Quality Bar & Workflow

### Step 1: Lock Positioning, P0 Scope & Global Ban List
1. Define three core product anchors: **Who it serves (target persona & usage context)**, **what high-frequency pain it solves**, and **what measurable metric defines v1 success**.
2. Review recurring negative reviews and retention gaps in comparable products, define the differentiated value loop and monetization path, and cut off-tone gamification or bloat.
3. Separate **P0 must-have scope**, future roadmap items, and the global **Ban List (Explicit Non-Goals)** in `docs/prd/00-master-prd.md`.

### Step 2: Match PRD Granularity to Context Size
1. **Single Module / Pure Backend API**: Author one spec per use case or bounded context, targeting **100–300 lines** (capped under 500 lines for complex modules).
2. **Multi-Screen Client / Full-Stack App**: Split by independent route into "1 Master PRD + N Screen PRDs" (e.g., `01-collection-home-prd.md` through `13-auth-verification-prd.md`), with a routing index table in the master doc to isolate cross-screen context noise.

### Step 3: Four-Dimension Product Evaluation Matrix
When comparing core user-flow candidates, present a structured table with a clear primary recommendation and rationale across four dimensions:
- **Steps to Core Value**: How many steps a new user needs to complete the first value loop, and whether forced login blocks them;
- **Edge & Failure Experience**: Natural fallback paths for offline use, weak-network timeouts, denied permissions, or low-quality inputs;
- **Per-Action & Cloud Operating Cost**: Multimodal AI call frequency, media bandwidth, and database write overhead;
- **Compliance & App-Store Review Risk**: Just-in-time permission requests, privacy transparency, and subscription disclosure compliance.

### Step 4: Write Screen PRD Draft & Ban List
1. Record every rejected feature or tempting default (e.g., multi-photo carousels, sticker filters, silent background DB writes, unapproved extra screens) immediately in the top **Ban List**.
2. Structure every draft under `docs/prd/` into five sections: (1) Page Positioning & Ban List -> (2) Entry/Exit Route Table -> (3) Core Features & Business Rules -> (4) Page States & Error Fallbacks -> (5) Checkable Acceptance Criteria.

## 3. Unambiguous Acceptance Self-Check

Before handing off any PRD draft, eliminate vague phrasing:

| Forbidden Vague Phrase | Required Testable Acceptance Criterion |
| :--- | :--- |
| "Fast response, smooth UX" | Specify latency/fallback targets (e.g., local-first write, retry prompt on timeout without deducting quota) |
| "Friendly error handling" | Specify exact state branches (e.g., low confidence marks item pending; technical error logs telemetry and returns smoothly to ready state) |
| "Support common actions" | Enumerate every legal entry/exit route and explicitly list excluded features in the Ban List |

- **Required Deliverables**: 4-dimension evaluation table + updated master or screen PRD draft (including Ban List and placeholder for post-UI backfill).

## 4. Prohibitions

1. **No Premature Coding**: Never create or edit production code before the PRD draft is approved.
2. **No Unsolicited Feature Creep**: Never inject undiscussed social feeds, streaks, badges, or popups from generic templates.
3. **No Micro-UI Implementation Leakage**: Before `ui-design-system` finalizes interactive visual designs, keep the PRD focused on business rules, state branches, and non-goals—never hardcode pixel dimensions, drawer heights, or button coordinates in advance (backfill those from real controls after visual sign-off).

> **Progressive Disclosure**: Move domain-specific competitor matrices, interview scripts, or regulatory checklists into `references/` under this directory (200–300 lines per file) to keep `SKILL.md` concise (recommended <= 500 lines).
