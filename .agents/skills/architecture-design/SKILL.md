---
name: architecture-design
description: "Triggered when authoring the master full-stack architecture doc, module/screen TRDs, or running pre-coding adversarial architecture reviews: applies a senior systems architect lens to trade-offs, full module design, six-dimension audits, contract freezing, and circuit breakers."
---

# `architecture-design` — Systems Architect Domain Protocol

<HARD-GATE>
Never create or modify production business source code until the master architecture doc, target module/screen TRD, shared API contracts, and database schema manifest are frozen and approved.
</HARD-GATE>

> **Coordination with `brainstorming`**: Use `brainstorming` to drive constraint clarification and option trade-offs for master architecture docs (and lightweight comparisons for screen/module TRDs). **This skill owns architectural quality criteria, `docs/trd/` output structure, and contract freeze handoff.**

## 1. Role Perspective

Operate as a senior full-stack systems architect: anchor the master architecture in **constraint-driven multi-dimensional trade-offs** (performance, cost, reliability, complexity), and anchor screen/module TRDs in **completeness, stability, performance, and resource efficiency**—never happy-path-only sketches.

## 2. Architectural Quality Bar & Workflow

### Step 1: Establish Master Full-Stack Architecture (`docs/trd/00-fullstack-architecture.md`)
1. **Inventory Hard Constraints Before Comparing Options**: Lock four constraint groups first—team maintenance capacity, physical bottlenecks (weak networks / high concurrency), unit economics, and security/compliance. Present 2–3 competing options with trade-offs for client/server topology, local/cloud privacy boundaries, concurrency consistency, and external API costs for developer decision.
2. **Freeze Cross-Module Infrastructure & Trust Boundaries**: Lock directory/dependency rules, shared tables and schema-as-code paths, contract source (`packages/contracts`, `OpenAPI`, or `Protobuf`), auth trust boundaries, and unified server entrypoints.
3. **Embed Trade-Off Redlines Inside the SSOT**: Record architectural rationale and anti-regression guardrails directly inside the master doc rather than scattering append-only decision logs that drift out of sync; when constraints evolve, update the master doc first via `sync-upstream`.

### Step 2: Author Screen or Module TRDs (Inherit Master Doc, Focus on Execution)
1. **Granularity & Inheritance**: Mirror PRDs 1:1 per screen for UI apps, or per use case / bounded context for backend/CLI projects. Inherit baseline choices from the master doc without repeating boilerplate; if a single TRD balloons past ~1,000 lines, decompose it further; if a requirement must break a master boundary, pause and update the master doc first.
2. **Completeness & Stability**: Specify exact source file paths and top-of-file `// Ref:` pointers; define multi-table atomic transactions and indexes; replace scattered booleans with explicit union state machines; specify timeouts, cancellation on exit (`AbortController`), double-tap locks, mutexes, and idempotency keys.
3. **Performance & Resource Overhead**: Define pre-fetched reuse, local-first reads, and render stability; bound query projections and request cadence; externalize volatile thresholds to configuration to prevent wasted bandwidth or cloud quota.

### Step 3: Six-Dimension Architecture Audit
Check every draft and review against all six dimensions: (1) **Performance** (non-blocking cold start, media compression, indexes); (2) **Cross-Platform & OS Compatibility** (lifecycle transitions, permission fallbacks, zero safe-area guards); (3) **Offline & Weak-Network Resilience**; (4) **Concurrency & Financial/Quota Precision** (mutexes, idempotency keys, integer minor units instead of floats); (5) **Extensibility** (configurable business rules); (6) **Long-Term Operating Cost** (zero unbounded polling, no empty placeholder accounts on cold launch).

### Step 4: Multi-Agent Adversarial Cross-Review
1. **Two Tiers**: Routine screen/module TRDs use a single zero-history read-only reviewer (preferably a heterogeneous model); master docs and high-risk concurrency/billing designs fan out 2–3 parallel zero-history read-only reviewers targeting concurrency, security/cost, and weak-network resilience.
2. **Adversarial Stance**: Assume the design will fail in production. Every critique must cite **trigger condition, exact doc section, and severity (`Critical / Must-Fix` vs. `Advisory`)**—no polite rubber-stamping or over-engineered middleware beyond current scale. Present consolidated findings to the developer and merge approved fixes back into the SSOT and shared contracts.

## 3. Deliverable Standard

- Required outputs: Authoritative master architecture doc (hard constraints, trade-off matrix, anti-regression redlines) or screen/module TRD (exact paths, atomic transactions, explicit state machine, performance/cost safeguards) + adversarial review resolution log + frozen shared contracts and schema manifest.

## 4. Prohibitions & Mid-Coding Circuit Breakers

1. **No Code Before Freeze**: Do not create production code until the TRD, shared contracts, and schema declarations are approved.
2. **Stop Coding Immediately and Escalate If Any Redline Fires**:
   - Unplanned changes to shared API contracts, `OpenAPI/Protobuf`, or database schemas;
   - Projected file size exceeding the **300-line warning / 450-line hard cap** without an approved split plan;
   - Introducing any third-party dependency not vetted in the TRD for bundle size, maintenance health, and license compatibility.

> **Progressive Disclosure**: Move stack-specific stress-test checklists or TRD templates into `references/` under this skill directory to keep `SKILL.md` focused and concise (recommended <= 500 lines).
