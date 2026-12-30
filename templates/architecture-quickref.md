# Full-Stack Layering, State & Client Boundary Quick Reference (L2 Hot Path)

> Scaling Tip: Start with this single quick-reference sheet; as the repository grows, split it into topic-specific `.agents/rules/*.md` files auto-mounted via path globs.

## 1. Horizontal Module Isolation & Vertical Three-Layer Dependencies
- **Client Modules (`apps/mobile/src/features/<name>/`)**: `screens / components / hooks` (UI & state binding) `-> model / application` (100% pure TypeScript logic & use cases) `<- data` (local SQLite & cloud API adapters), sharing top-level `packages/contracts`.
- **Server Modules (`apps/server/src/contexts/<name>/`)**: `delivery` (auth, validation, response framing) `-> domain / application` (pure domain logic & orchestration) `<- infrastructure` (database & external service adapters), sharing top-level `packages/contracts`.
- **Hard Boundaries**: Never penetrate private subdirectories across modules—import strictly from the target module's root `index.ts`. Keep route shells thin (`<= 150` lines recommended), and enforce **300-line warning / 450-line hard cap** on business files.

## 2. Six Rules for State, Media Paths & Account Lifecycle
1. **Single Source of Truth State**: Store only canonical business entities and explicit phase union types (e.g. `'idle' | 'identifying' | 'identified'`). Compute derived counts and permission flags via pure selectors.
2. **Zero Top-Level Mutable Caches**: Never declare module-level `let` or `var` caches in business files to prevent cross-account or concurrent-request state bleed.
3. **Five-Step Realtime Convergence**: When combining snapshot fetches with live subscriptions, always converge in order: subscribe -> buffer incoming events in memory -> fetch snapshot -> deduplicate/merge by version -> switch to direct stream pass-through.
4. **Strict Separation of Sign-Out vs. Account Deletion**: On **sign-out or account switch**, clear in-memory stores and discard stale auth callbacks while preserving unowned local offline records with account-scoped queries. On **account deletion**, purge both cloud data and local data belonging to that account per store compliance policies.
5. **Sandbox-Agnostic Local Media Persistence**: Never persist temporary cache paths or absolute OS sandbox paths that rotate across app updates/reinstalls. Persist `local-media://<category>/<filename>` relative identifiers and resolve the active container directory at render time.
6. **1:1 UI Fidelity & Silent-Success UX**: Replicate approved interactive canvases faithfully without inventing extra filter bars or fake OS status bars. Routine saves and toggles give instant in-place visual feedback with zero success banners; reserve single bottom error toasts strictly for actionable failures or degraded fallbacks.
