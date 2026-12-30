---
name: github-reuse-scout
description: "Triggered before greenfield scoping or building complex modules: decomposes needs into whole-product and sub-module queries, searches GitHub and package ecosystems, inspects remote trees and licenses, and prevents reinventing mature open-source wheels."
---

# Open-Source Reuse Scouting Protocol (`github-reuse-scout`)

## Core Principle

Never search GitHub using only a local marketing product name. Product ideas describe **user problems**, while high-star repositories are indexed by **category starter templates** or **standalone technical building blocks**. Complete all four steps below before designing architecture or writing code.

## Four-Step Scouting Pipeline

### 1. Two-Layer Keyword Decomposition
Translate the product idea or module into two layers of English technical search queries:
1. **Whole-Product / Starter Layer**: Build 1–2 queries for existing open-source alternatives or starter kits (e.g., `"invoice generator" nextjs`, `"habit tracker" expo`).
2. **Core Technical Sub-Module Layer**: Break the system into **3–5 reusable building blocks** (e.g., scraper, structured parser, canvas editor, export engine, domain algorithm package) and construct targeted English queries for each.

### 2. Multi-Channel Search
Combine structured API search and curated lists, prioritizing repositories updated within the last 18 months (`Stars >= 30` by default):
- **GitHub CLI / API Search**: Run `gh search repos "<query>" --sort stars --limit 5 --json fullName,stargazersCount,updatedAt,licenseInfo,description` (or web search `site:github.com` when `gh` is unavailable).
- **Curated Lists & Registries**: Search `site:github.com awesome <topic>` plus mainstream registries (`npm`, `PyPI`, `crates.io`) for mature libraries.

### 3. Remote Tree & Dependency Inspection
**Never recommend a repository based solely on its title or README blurb.** For the top 2–4 candidates, inspect the remote directory tree and manifest (`gh api repos/<owner>/<repo>/git/trees/HEAD?recursive=1`, `package.json`, `pyproject.toml`, or `go.mod`) before cloning:
1. Confirm it is a working modular implementation rather than an empty demo.
2. Identify exact reusable directory paths (e.g., `packages/parser/`, `src/prompts/`).
3. Inspect its underlying dependencies—installing a battle-tested library directly is often cleaner than forking a whole app.

### 4. Output the Open-Source Reuse & License Risk Matrix
Deliver a structured decision table with explicit license risk tags:

| Layer / Module | Candidate Repo & Activity | License Risk Tier | Recommended Reuse & Exact Path |
| :--- | :--- | :--- | :--- |
| Starter / Sub-Module A | `owner/repo` (Stars / Last Update) | `[GREEN] MIT / Apache-2.0 / BSD` | Install underlying library or extract target directory |
| Sub-Module B | `owner/repo` (Stars / Last Update) | `[RED] GPL / AGPL` | Strong copyleft: never copy into closed-source commercial code; reference ideas only |

Follow with a concise two-part summary: **(1) Recommended libraries to install directly**, and **(2) Boilerplate saved vs. core differentiators to build in-house**.

## Prohibitions
- Never fabricate repository names or star counts from memory without remote inspection.
- Never copy `GPL` or `AGPL` code into closed-source commercial repositories.
- Stay strictly read-only during evaluation; never clone repos or edit application code before developer sign-off.
