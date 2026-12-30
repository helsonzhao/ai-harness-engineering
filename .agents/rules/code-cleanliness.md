---
paths: ["apps/**/*.ts", "apps/**/*.tsx", "src/**/*.ts", "src/**/*.tsx", "packages/**/*.ts"]
# For Cursor (.cursor/rules/*.mdc), replace `paths` above with `globs: ["apps/**/*.ts", ...]`
---

# Source Context Cleanliness Rules (Mapped to `ARCHITECTURE.md` `ARCH-06`)

Whenever editing application or tooling source files, enforce these four context-hygiene rules:

1. **Self-Documenting Names**: Booleans, functions, and enums must state explicit domain intent (e.g., `isDailyQuotaExhausted` instead of `flag2` or magic numbers) so agents do not chase meaning across files.
2. **Short Functions & Single Responsibility**: Single-file limits are **300 lines (warning) and 450 lines (hard cap)**. Keep orchestration functions focused on the main business flow, extract formatting and boundary checks into 20–30 line pure helpers, and avoid deep nesting.
3. **Zero Dead Comments & Zero Duplication**: Extract shared logic into pure functions; never commit commented-out code blocks, temporary debug logs, or stale comments—leave history to Git.
4. **Defer Legacy Broken Windows to Separate Sessions**: When encountering legacy violations while implementing a new requirement, do not launch an unrelated broad refactor in the same session; list them explicitly in your closing summary for a dedicated cleanup session.

- **Enforcement Gate**: `npm run check:gates && npm run check:arch`
