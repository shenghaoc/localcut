# Requirements: Solid 2.0 Migration

> Status: **Planned.** Not started. Source of truth for the API mapping is the
> official guide at <https://docs.solidjs.com/migration/from-solid-1>; this spec
> scopes it to LocalCut and records the one blocking ecosystem gap (Ark UI).

## Context

Solid 2.0 went stable on 2026-11-16 (`solid-js@2.0.4`, `@solidjs/web@2.0.4`,
`@solidjs/vite-plugin@3.0.1` at time of writing). LocalCut is on
`solid-js@1.9.20` + `vite-plugin-solid@2.11`. Solid usage is confined to the
main-thread UI (`src/ui/`, `src/features/`, `src/__browser__/`); the engine,
worker, protocol and the 230 node-environment `*.test.ts` files do not import
Solid and are out of scope except as regression gates.

Measured surface (commit `3b87329`):

| Area | Count |
| --- | --- |
| Files importing `solid-js*` | 69 (71 `.tsx` total) |
| `createEffect` call sites | 50 across 24 files |
| `on(...)` helpers | 6 (App ×2, Inspector ×2, TranscriptPanel, DocsArticle) |
| `onMount` | 12 across 11 files |
| `createComputed` | 1 (CaptionStyleInspector) |
| `untrack` | 4 (ExportDialog ×2, RecordPanel ×2) |
| `classList=` | 7 across 5 files |
| `<Index>` | 1 (AutoZoomPanel) |
| `splitProps` | 1 (components/button.tsx) |
| `ErrorBoundary` | 1 wrapper (ui/ErrorBoundary.tsx) |
| `createStore` (`solid-js/store`) | 1 file (ConvertPage), predicate-path setters |
| `solid-js/web` imports | 18 (`render` ×13 incl. 11 browser tests + PiP; `Portal` ×5) |
| `lucide-solid` | 28 files, 42 distinct icons |
| `@ark-ui/solid` | 9 files: Popover ×5, Tabs ×1 (+1 test), ToggleGroup ×2, Menu ×1 |
| Not used | `createResource`, `batch`, `produce`, `createMutable`, `Suspense`, `Dynamic`, `lazy`, `use:`/`on:`/`attr:` namespaces, lowercase handlers |

## R1 — Toolchain

- **R1.1** Depend on `solid-js@^2.0.4` and `@solidjs/web@^2.0.4`; replace `vite-plugin-solid` with `@solidjs/vite-plugin@^3` in `vite.config.ts` and `vitest.browser.config.ts`.
- **R1.2** `tsconfig.json`: `jsx: "preserve"`, `jsxImportSource: "@solidjs/web"`. DOM `JSX`/`ComponentProps` types come from `@solidjs/web`; renderer-neutral `Component`/`Element` from `solid-js`.
- **R1.3** The Vite+ core (`@voidzero-dev/vite-plus-core@1.1.0`, aliased as `vite`) must satisfy the plugin's `vite ^8 || ^9` peer, or the incompatibility is resolved before any source work begins.
- **R1.4** pnpm only; lockfile regenerated; `allowBuilds` policy in `pnpm-workspace.yaml` unchanged unless a new dependency needs a postinstall (justify in the PR).
- **R1.5** No `solid-js/web`, `solid-js/store`, `vite-plugin-solid`, `lucide-solid` or `@ark-ui/solid` import remains anywhere in `src/`, `tests/`, or config.

## R2 — Third-party UI dependencies

- **R2.1** `lucide-solid` (peer `solid-js ^1.4.7`, imports `solid-js/web`) is replaced by `@lucide/solid` (peer `solid-js ^2.0.0-rc.0`). Icon component names and props are preserved at call sites.
- **R2.2** `@ark-ui/solid` has **no Solid 2 release** (5.40.1 and 6.0.0-next.0 both import `solid-js/web` and `solid-js/store`, and `@zag-js/solid` likewise). Ark is replaced by in-house headless primitives in `src/ui/components/` (see design §3), unless the owner chooses to defer the migration (design §0).
- **R2.3** Replacement primitives preserve every accessibility behaviour Ark provided at the existing call sites: focus restore to trigger on close, Escape to close, outside-click dismiss, WAI-ARIA Tabs keyboard model (Arrow/Home/End, automatic activation), toggle-group roving focus with `aria-pressed`, menu-button keyboard model (Arrow/Home/End/Escape, activate on Enter/Space, close on select).
- **R2.4** Primitives are unstyled; styling stays in `src/global.css` under the existing class names / `data-*` attributes so the visual output is unchanged.

## R3 — Reactive semantics

- **R3.1** Every `createEffect` uses the Solid 2 split form: tracked compute → untracked effect (with returned cleanup). No signal writes in compute functions, memos, or component bodies.
- **R3.2** `on(...)` is removed; `defer: true` call sites keep deferred behaviour via the effect `defer` option.
- **R3.3** `onMount` → `onSettled`; effect-local `onCleanup` → returned cleanup; component-level `onCleanup` stays.
- **R3.4** `createComputed` in `CaptionStyleInspector` is replaced with a function-form `createSignal` (writable derived draft) so the draft still re-seeds before DOM update.
- **R3.5** Writes are microtask-batched in Solid 2. Every handler that writes a signal and then reads it (directly or via a memo) in the same synchronous block is audited and fixed — either by using the local value, or `flush()` at a genuinely imperative boundary. No `flush()` inside worker-message handlers on hot paths.
- **R3.6** `untrack` remains only for intentional one-shot reads (each surviving site carries a comment saying why).
- **R3.7** Development builds emit **zero** Solid reactive diagnostics during the manual smoke script in design §7.

## R4 — Template / JSX

- **R4.1** `classList` → object/array `class`. `splitProps` → `omit`. `<Index>` → `<For keyed={false}>` (item accessor, numeric index). `ErrorBoundary` → `Errored` (fallback gets an error accessor + reset).
- **R4.2** `<Show keyed>` narrowing (13 sites) still compiles and behaves; callback children re-verified.
- **R4.3** `Portal` and `render` import from `@solidjs/web`. The Document-PiP `render()` into `win.document.body` in `RecordPanel` keeps working; event delegation is now per-root, so PiP buttons must be click-verified.

## R5 — Architectural hard gates unchanged

- **R5.1** No change to worker, SAB clock, GPU, codec or `VideoFrame` lifetime code. The rAF clock loop in the UI must not gain per-frame allocations or extra reactive work.
- **R5.2** `vp run check` green; `vp run test:browser` green; E2E green. Test count must not decrease; new primitives add tests.

## R6 — Documentation

- **R6.1** `.kiro/steering/tech.md`, `.kiro/steering/style.md`, `.kiro/skills/solid-patterns/SKILL.md`, and the `AGENTS.md` review guidelines reflect Solid 2 idioms (split effects, returned cleanup, `onSettled`, write staging).
- **R6.2** `.kiro/specs/editor-kit-ark-ui/` gets a superseded note pointing here for the primitive layer.
