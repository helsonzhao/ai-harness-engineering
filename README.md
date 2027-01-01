# AI Harness Engineering — Official Companion Code & Starter Kit

**English** | [简体中文](./README.zh-CN.md)

> **Official open-source companion repository for *The Art of AI Harness Engineering* (shared by both the English and Chinese editions).**
> Every workflow skill, rule file, static gate, and runtime script in this repository was forged during real-world commercial app delivery (anchored by `Stellmeet` and `Wildseen` and continuously refined across subsequent production apps) to force AI coding agents to produce reliable, maintainable software. Treat this kit as a reusable seed library—trim it to your stack and keep harvesting your own rules, skills, and gates over time.

> **Book & Official Site:** [*The Art of AI Harness Engineering: Shipping Full-Stack Mobile & Cloud Apps with AI Coding Agents*](https://helsonzhao.github.io/ai-harness-engineering/) (Part of *The Art of Engineering Series*, by Zijian Zhao — Kindle eBook & 7"×10" Color Paperback on Amazon KDP; store links will be added upon ASIN publication).

## 1. Module Inventory (Core Essentials vs. Optional Advanced Modules)

The kit contains **11 workflow skills**, **7 static gate modules** (`packages/tooling/src/`), **7 runtime helper scripts** (`scripts/`), **2 agent rules**, **3 starter templates**, **1 unified config**, and **3 verification/eval suites**, organized along the book's four engineering sections:

1. **Pillar 1 — Context Management (Chapters 2–3)**
   - `templates/AGENTS.md.template` **[Core]**: <= 100-line L1 global collaboration router supporting multi-agent distribution and action-triggered L1 -> L2 -> L3 routing.
   - `templates/ARCHITECTURE.md.template` **[Core]**: Five-part executable L2 full-stack architecture charter (three-layer intra-module isolation and 300/450-line file caps).
   - `templates/architecture-quickref.md` **[Core]**: Quick-reference card for client `features/` and server `contexts/` unidirectional dependencies, SSOT state, sign-out vs. account-deletion boundaries, `local-media://` sandbox-agnostic media URIs, and 1:1 UI fidelity with silent-success UX.
   - `.agents/skills/sync-upstream/SKILL.md` **[Core]**: Upstream-first synchronization protocol—update PRDs, TRDs, interactive canvas bundles, and shared contracts before touching code (reverting unauthorized scope creep with `git restore`), enforcing zero half-updated docs all the way down to bottom acceptance checklists.
   - `.agents/rules/code-cleanliness.md` **[Core]**: Path-scoped source cleanliness and context-denoising rules.
   - `.agents/rules/completion-check.md` **[Core]**: Closing repository hygiene scan and three-point zero-drift self-check (paired with `verification-before-completion`).
   - `scripts/scaffold-context.ts` **[Core]**: Full-stack module directory & guardrail-header scaffolder (`--layer server|client`) with single public `index.ts` entrypoints.
   - `scripts/sync-agent-adapters.ts` **[Core]**: Single-source multi-agent adapter distributor and cross-project governance syncer—idempotently generates `CLAUDE.md`, `GEMINI.md`, `.claude/skills/`, and `.cursor/rules/` from `AGENTS.md` and `.agents/skills/`, and supports `--from-template <dir>` to incrementally sync `.agents/` and `packages/tooling/` into existing repos without touching `AGENTS.md` or business code.
   - `packages/tooling/src/doc-gardener.ts` **[Core]**: Active repository hygiene scanner and tamper guard checking broken Markdown links/backtick paths (`[DOC-DRIFT]`), `.harness-lock.json` SHA-256 fingerprints (`[HARNESS-LOCK-DRIFT]`), and unused exports (`[DEAD-EXPORT]`).
2. **Pillar 2 — Behavioral Management (Chapters 4–6)**
   - `.agents/skills/product-design/SKILL.md` **[Core]**: Senior PM protocol for master/screen PRD scoping, 4-dimension evaluation, ban lists, and unambiguous acceptance criteria.
   - `.agents/skills/github-reuse-scout/SKILL.md` **[Core]**: Two-layer open-source scouting, remote tree inspection, and license risk triage before writing custom code.
   - `.agents/skills/ui-design-system/SKILL.md` **[Core]**: Visual/UX protocol covering `390×844` baseline & `375×667` small-screen rulers, modal/drawer/chevron grammar, modular interactive HTML canvases, and shared theme/i18n token extraction.
   - `.agents/skills/architecture-design/SKILL.md` **[Core]**: Full-stack master architecture, screen TRD design, 6-dimension audits, and multi-agent adversarial review.
   - `.agents/skills/brainstorming/SKILL.md` **[Core]**: Pre-coding clarification and 2–3 option trade-off convergence gate for `R2–R4` changes.
   - `harness.config.json` & `packages/tooling/src/run-gates.ts` **[Core]**: Config-driven unified static gate engine with `CUSTOM_GATE_PLUGINS` extension hooks and built-in `REFERENCE_CLIENT_GATE_PLUGINS` blocking sandbox paths (`MEDIA-01`), noisy success toasts (`UX-01`), UI `console.log` noise (`LOG-01`), and root-layout async `return null` (`COMPAT-01`).
   - `packages/tooling/src/arch-check.ts` **[Core]**: TypeScript AST full-stack architecture boundary checker covering client `features/` and server `contexts/` I/O SDK leaks, impure domain imports, cross-module deep imports, and mutable top-level state.
   - `packages/tooling/src/check-i18n.ts` **[Core]**: TypeScript AST gate blocking hardcoded JSX/Alert/Toast copy and verifying narrow/medium/wide (`12/22/32` visual units; CJK = 2, Latin = 1) multilingual width budgets (`checkLocaleVisualBudgets`).
   - `packages/tooling/src/check-ui-tokens.ts` **[Core]**: Static gate blocking hardcoded `#hex` / `rgb()` / `hsl()` color literals outside theme definitions and enforcing reasoned `harness-ignore` comments (`inspectHarnessIgnore` / `HARNESS-IGNORE-NO-REASON`).
   - `packages/tooling/src/check-zod-json.ts` **[Core]**: Static gate blocking unvalidated `JSON.parse()` calls lacking `.parse()` / `.safeParse()` runtime schema validation.
   - `.agents/skills/prd-acceptance/SKILL.md` **[Core]**: Screen acceptance protocol covering 4-point logic robustness checks, 4-zone viewport `File:Line` audits, independent read-only adversarial diff review, and 4 anti-blindspot test checks.
   - `.agents/skills/verification-before-completion/SKILL.md` **[Core]**: Mandatory post-edit fresh command verification protocol blocking unverified success claims.
   - `test/simulations/sim-harness.ts` & `test/simulations/example-5d-sim.ts` **[Core]**: 5-dimension live-backend integration test harness with anti-tautology mutation assertions and concurrency idempotency checks.
   - `test/evals/eval-benchmark.ts` **[Core]**: Offline LLM/VLM evaluation harness benchmarking prompt revisions and model tiers on accuracy, schema completeness, P50/P95 latency, and cost.
   - `.agents/skills/scientific-debugging/SKILL.md` **[Core]**: Four-step evidence-based debugging protocol ("no fixes without root-cause logs and failing repro test") with 3/5-round circuit breakers.
   - `scripts/query-telemetry.ts` **[Optional / Structured Telemetry Reference]**: Agent-queryable local JSONL telemetry CLI with `start`/`ok`/`fail` phase filtering, `+Δms` timeline deltas, and automatic secret/GPS/sandbox-path redaction.
3. **Pillar 3 — State Management & Spec-Driven Delivery (Chapters 7–8)**
   - `.agents/skills/spec-plan/SKILL.md` **[Core]**: Five-file isolated change directory protocol, five static pre-flight conflict checks, three-step plan self-check, cross-session progress handoff, and post-merge archival.
   - `.agents/skills/task-relay/SKILL.md` **[Core]**: File-path-based single-task subagent handoff, full commit-range independent review, and 3/5-round escalation circuit breakers.
   - `scripts/verify-features-lock.ts` **[Optional / High-Compliance]**: Tamper-proof SHA-256 acceptance criteria lock stripping mutable `passes` booleans and blocking incomplete merges.
   - `scripts/boot-worktree-sandbox.ts` **[Optional / Parallel Worktrees]**: Deterministic per-worktree sandbox provisioner allocating collision-free dev ports, isolated SQLite databases, and test namespaces.
4. **Full-Stack Server & Commercial Launch (Part V, Chapters 9–10)**
   - `packages/tooling/src/check-schema-usage.ts` **[Core]**: Static reconciliation gate blocking queries against database fields undeclared in `manifest.ts`.
   - `scripts/verify-release-readiness.ts` **[Core]**: Zero-dependency pre-release commercial readiness gate verifying production HTTPS endpoints, test key prefixes, opaque PNG app icons (IHDR `colorType` + `tRNS` byte inspection), legal URLs, personal developer account category/claim redlines, and forbidden permissions.
   - `scripts/cdp-store-submit.ts` **[Optional / Web-Form Fallback]**: Zero-dependency Chrome DevTools Protocol (CDP) + native WebSocket store draft injector with strict `R4` human final-submit lock and PNG receipt capture.

## 2. Quick Verification & Common Commands

### 2.1 Zero-Dependency Self-Tests (Node.js 22.18+ / v24+ native TS stripping — no `npm install` needed; use `npx tsx` on older Node)

```bash
# 1. Undeclared database field static check (SCHEMA-01-UNDECLARED-FIELD)
node packages/tooling/src/check-schema-usage.ts

# 2. Repository hygiene scanner ([DOC-DRIFT] + [HARNESS-LOCK-DRIFT] + [DEAD-EXPORT])
node packages/tooling/src/doc-gardener.ts --self-test

# 3. Unified gate engine (with reference client plugins), UI color tokens & Zod JSON gates
node packages/tooling/src/check-ui-tokens.ts --self-test
node packages/tooling/src/check-zod-json.ts --self-test
node packages/tooling/src/run-gates.ts --self-test

# 4. Full-stack module scaffolder & reserved-name guard
node scripts/scaffold-context.ts --self-test

# 5. Multi-agent adapter distributor & --from-template syncer
node scripts/sync-agent-adapters.ts --self-test

# 6. Tamper-proof acceptance criteria lock (optional)
node scripts/verify-features-lock.ts --self-test

# 7. Parallel worktree sandbox port/storage isolator (optional)
node scripts/boot-worktree-sandbox.ts --self-test

# 8. Pre-release commercial readiness gate (prod env, opaque PNG, legal URLs, account redlines, permissions)
node scripts/verify-release-readiness.ts --self-test

# 9. CDP store draft injector (metadata limits & R4 human final-submit guard)
node scripts/cdp-store-submit.ts --self-test

# 10. Local JSONL telemetry CLI (start/ok/fail phases, +Δms deltas, PII/GPS/sandbox redaction)
node scripts/query-telemetry.ts --self-test

# 11. 5-dimension live-backend contract test & anti-tautology mutation demo
node test/simulations/example-5d-sim.ts

# 12. Offline LLM/VLM evaluation benchmark skeleton
node test/evals/eval-benchmark.ts --self-test
```

### 2.2 TypeScript Compiler API AST Gates (requires `npm install` for `typescript` & `tsx`)

```bash
npm install

# Full-stack architecture boundary & deep-import AST gate (--self-test runs fixtures; default scans apps/ & src/)
npx tsx packages/tooling/src/arch-check.ts --self-test
npm run check:arch

# Hardcoded UI copy AST gate & 12/22/32 multilingual visual-width budget checker
npx tsx packages/tooling/src/check-i18n.ts --self-test
npm run check:i18n
```

### 2.3 Daily Scaffolding, Multi-Agent Sync & Sandbox Commands

```bash
# Scaffold a standard server bounded context or client feature module
node scripts/scaffold-context.ts discoveries --layer server
node scripts/scaffold-context.ts capture --layer client

# Distribute AGENTS.md & .agents/skills/ to Claude / Gemini / Cursor
# (Copy templates/AGENTS.md.template to AGENTS.md at your project root, or set HARNESS_TARGET_ROOT)
node scripts/sync-agent-adapters.ts --dry-run
node scripts/sync-agent-adapters.ts

# Incrementally sync shared .agents/ rules/skills and packages/tooling/ from a cross-project governance template
node scripts/sync-agent-adapters.ts --from-template ../ai-harness-template --dry-run

# Run doc hygiene & harness lock checks against a workspace (defaults to cwd; override with HARNESS_TARGET_ROOT)
node packages/tooling/src/doc-gardener.ts

# Run the unified config-driven static gate engine
npm run check:gates

# Run pre-release commercial readiness verification against your project manifest
node scripts/verify-release-readiness.ts --config release-readiness.json

# Provision an isolated worktree sandbox for parallel subagents (optional)
node scripts/boot-worktree-sandbox.ts report feat/discoveries-report
```

## License

[MIT](./LICENSE)
