# Tasks: Solid 2.0 Migration

> Status: **Implemented.** Owner chose Option A (replace Ark). Each phase is a
> separate PR that leaves `vp run check` green. Open before the last merge:
> T3.5 (manual Document PiP check) and T3.7 (e2e green in CI).

## T0 — Gates

- [x] **T0.1** Owner confirms Option A (replace Ark UI) from design §0.
- [x] **T0.2** Confirm `@voidzero-dev/vite-plus-core@1.1.0` satisfies `@solidjs/vite-plugin@3` peers (`vite ^8 || ^9`, `@babel/core`, `@solidjs/babel-plugin`). If not, stop and report.
  - Satisfied. vite-plus-core 1.1.0 bundles Vite 8.3.3 (`bundledVersions.vite`, `import('vite').version`). All 12 Vite exports the plugin imports exist. The alias's own `1.1.0` version string is already covered by the existing `peerDependencyRules.allowAny: [vite]` (same as `@tailwindcss/vite` and `vite-plugin-pwa`); no new override. `@babel/core` and `@solidjs/babel-plugin` are optional peers, loaded only for the plugin's `babel` option; the default path uses `@solidjs/compiler`, which ships prebuilt binaries as optional dependencies (no postinstall, so `allowBuilds` is unchanged).
- [x] **T0.3** Record baseline: node test count, browser test count, `vp build` bundle sizes.
  - Baseline at `3b87329`: node 225 files / 2508 tests; browser 16 files / 52 passed + 5 skipped (57); `index-*.js` 921.68 kB (277.80 kB gzip); `index-*.css` 189.72 kB (30.29 kB gzip).

## Phase 1 — Exit Ark UI (still on Solid 1.9)

- [x] **T1.1** `src/ui/components/popover.tsx` — native `popover` + CSS anchor positioning; controlled `open`/`onOpenChange`; `modal`; focus restore; `CloseTrigger`.
- [x] **T1.2** `src/ui/components/tabs.tsx` — WAI-ARIA tabs, controlled value, roving tabindex.
- [x] **T1.3** `src/ui/components/toggle-group.tsx` — single/multiple, `aria-pressed`, roving focus.
- [x] **T1.4** `src/ui/components/menu.tsx` — menu-button pattern, `onSelect` closes.
- [x] **T1.5** Browser tests for T1.1–T1.4 (keyboard, focus restore, controlled state, outside dismiss).
- [x] **T1.6** Migrate popovers: `ExportDialog`, `BundleDialog`, `InterchangeMenu`, `MediaBin`, `Toolbar` (command search). Remove the now-redundant `<Portal>` wrappers.
- [x] **T1.7** Migrate `App.tsx` side-rail Tabs; keep `activeSideRailTab` app-owned; verify programmatic switches.
- [x] **T1.8** Migrate ToggleGroups in `Toolbar.tsx` and `Timeline.tsx`.
- [x] **T1.9** Migrate application `Menu` in `Toolbar.tsx`.
- [x] **T1.10** Port Ark `data-scope`/`data-part` selectors in `src/global.css` to the new attributes; no visual diff.
  - `global.css` had no `data-scope`/`data-part` selectors. The primitives emit the attributes the CSS already used (`data-state`, `data-selected`, `data-highlighted`, `data-disabled`). New `:where(.ui-popover)` rules replace the portal: they reset inherited text properties and set anchor placement. Dead popover `z-index` rules and `.media-info-popover { position: relative }` are removed (top layer). Computed styles and child geometry of the Export, file-details, menu and command-palette surfaces were compared against `main` in Chromium and match. Two intentional differences: keyboard-highlighted menu items now take real focus and show the existing hover ring, and opening a popover no longer adds document scrollbars (Ark's portal did, which shifted the toolbar 8px).
- [x] **T1.11** Rewrite `src/__browser__/SideRailTabs.browser.test.tsx`.
- [x] **T1.12** Remove `@ark-ui/solid`; add a superseded note to `.kiro/specs/editor-kit-ark-ui/`.

## Phase 2 — Toolchain + mechanical rewrite

- [x] **T2.1** Deps: add `solid-js@^2.0.4`, `@solidjs/web@^2.0.4`, `@solidjs/vite-plugin@^3.0.1`, `@lucide/solid`; bump `eslint-plugin-solid@^0.20.1`; remove `vite-plugin-solid`, `lucide-solid`. Regenerate `pnpm-lock.yaml`.
- [x] **T2.2** Swap plugin in `vite.config.ts` and `vitest.browser.config.ts`; set `jsxImportSource: "@solidjs/web"` in `tsconfig.json`.
- [x] **T2.3** Re-check eslint-plugin-solid rules (`imports`, `reactivity`, `prefer-for`); any downgrade carries a comment naming the false positive.
  - `imports`, `reactivity` and `prefer-for` keep their levels (warn, warn, error); no rule is downgraded and lint reports 0 warnings. The plugin's Solid 2 rules are enabled: `removed-api`, `no-single-arg-create-effect`, `no-store-mutation-outside-setter`, `no-write-in-pure-computation`, `no-boolean-enumerated-attribute`, `no-accessor-as-prop` and `validate-jsx-nesting` as errors, `no-unused-signal` as a warning. The server-function rules are left out (no server runtime).
- [x] **T2.4** Imports: `render`/`Portal` → `@solidjs/web` (18 sites); DOM `JSX` types → `@solidjs/web`; `createStore` → `solid-js`.
- [x] **T2.5** `lucide-solid` → `@lucide/solid` (28 files, 42 icons); confirm every icon name exists.
- [x] **T2.6** `classList` → `class` array/object (`RailEmpty`, `ProgramPanel`, `App`, `ScopePanel`, `ConvertPage`).
- [x] **T2.7** `components/button.tsx`: `splitProps` → `omit`.
- [x] **T2.8** `AutoZoomPanel`: `<Index>` → `<For keyed={false}>`.
- [x] **T2.9** `ui/ErrorBoundary.tsx`: `ErrorBoundary` → `Errored`; error accessor; reset still works.
  - Verified with a forced render-time throw on the dev build: the fallback renders with the error message and `role="alert"`. `reset` is passed through as before; the fallback still offers only Reload.
- [x] **T2.10** `onMount` → `onSettled` (12 sites / 11 files).
- [x] **T2.11** `CaptionStyleInspector`: `createComputed` → function-form `createSignal`.
- [x] **T2.12** `ConvertPage`: predicate/path store setters → draft setters (design §4).
- [x] **T2.13** Split effects, one commit per file in this order: `App.tsx` (8 incl. 2× `on`), `Inspector.tsx` (7 incl. 2× `on`, one `defer`), `RecordPanel.tsx` (6), `ExportDialog.tsx` (6), then the remaining 20 files (1–2 each, incl. `TranscriptPanel` and `DocsArticle` `on` sites).
- [x] **T2.14** Effect-local `onCleanup` → returned cleanup.
  - A TypeScript AST scan finds no `onCleanup` inside a `createEffect`/`createRenderEffect` effect callback.
- [x] **T2.15** Browser tests: `render` from `@solidjs/web`; keep the dispose handle; add `flush()` after setters/effect creation, or `await` user events.
- [x] **T2.16** `tsc --noEmit` and `vp build` green; app boots on dev and prod builds.
  - Dev build boots to the Accelerated tier in the desktop-app Chromium pane. Production build (`vp preview`, COOP/COEP) boots there to Accelerated; in Playwright Chromium it is cross-origin isolated, the service worker reaches `ready`, and the headless (no GPU adapter) tier is Limited WebCodecs with no console errors. The pane itself blocks service-worker script fetches, so registration fails there for every script.

## Phase 3 — Semantic audit

> Folded into the Phase 2 PR: the dev build cannot run cleanly without the
> write-staging and tracking fixes, and a red Phase 2 must not merge.

- [x] **T3.1** Write-staging audit per design §6 across `src/ui/` and `src/features/`. Log each fixed site in the PR description.
  - Static audit (TypeScript AST: reads after writes in a synchronous prefix, helper reads and writes, owned-scope writes) plus the dev-build smoke. Every fixed site is listed in the PR description.
- [x] **T3.2** Remove writes from component bodies/memos flagged by dev diagnostics.
- [x] **T3.3** Review the 4 `untrack` sites; keep only intentional one-shot reads, each with a reason comment.
  - The two ExportDialog sites are gone (`rangeEnd` is normalized at read; the split effect no longer needs the `settings` snapshot). The two RecordPanel sites remain, plus two new effect-fired actions (`startRequested`, `openDocumentPip`), all under one reason comment.
- [x] **T3.4** Confirm the rAF clock loop does no extra reactive work or allocation per frame (compare a performance trace before and after).
  - `clock.ts` and every clock read are unchanged. Measured on production builds in Playwright Chromium (Limited WebCodecs tier, no GPU adapter), 5 s of playback with the video clip selected, median of 3–4 runs, Solid 1.9 (`c48dacf`) → Solid 2: script 63.4 → 63.0 ms, task 324.8 → 328.2 ms, style recalcs 300 → 301, layouts 295 → 296, rAF frames 297 → 298, sampled allocation 11.6 → 6.1 MB, heap growth after a forced GC 637 → 675 KB. The Accelerated tier was not traced (needs a hardware GPU).
- [ ] **T3.5** Document PiP: click-verify every `RecorderControlStrip` button in the PiP window (event delegation is now per-root).
  - Open: `documentPictureInPicture` is unavailable in the desktop-app pane and in headless Chromium. The in-page `RecorderControlStrip` Stop button was exercised with a stubbed screen source.
- [x] **T3.6** Manual smoke script (design §7) with zero Solid dev diagnostics.
  - Zero Solid dev diagnostics across every step: import, play/pause, scrub, split, trim (real-mouse drag in Playwright on the dev build: in and out edges, then undo), every popover (Export, Bundle (trigger force-enabled; the pane has no directory picker), Interchange, Media details, command search), side-rail tabs by mouse and keyboard, timeline toggle group, application menu, caption import and style/segment edits, render queue (enqueue, stop-on-error, remove), Convert batch (two jobs, MP4 and WebM), Record panel with a stubbed screen source (countdown, recording, in-page strip Stop), `/docs` navigation with Back, the error boundary, and autosave restore. The PiP window is tracked by T3.5. The stubbed recording stays in `stopping` on both Solid 1.9 and Solid 2, because the hidden pane encodes no frames.
- [ ] **T3.7** `vp run check`, `vp run test:browser`, `vp run test:e2e` green; test count ≥ baseline from T0.3.
  - Local: `vp run check` green (225 files / 2508 tests, baseline 2508); `vp run test:browser` green (84 passed + 5 skipped, baseline 52 + 5 before the Phase 1 primitive tests); `vp run test:e2e` fails only `whip-publish` (no local MediaMTX; same as Phase 1), with 2 skipped and 2 serial tests not run. CI `whip-integration.yml` runs it against MediaMTX.

## Phase 4 — Docs

- [x] **T4.1** Update `.kiro/steering/tech.md` (Solid 2, `@solidjs/vite-plugin`).
- [x] **T4.2** Update `.kiro/skills/solid-patterns/SKILL.md` and `.kiro/steering/style.md`: split effects, returned cleanup, `onSettled`, write staging, no writes in compute.
  - Also `.kiro/steering/testing.md`: `render` from `@solidjs/web` and `flush()` at browser-test assertion boundaries.
- [x] **T4.3** Update the `AGENTS.md` P1 bullet "missing `onCleanup`" to also cover returned effect cleanup.
- [x] **T4.4** Add this spec to the `AGENTS.md` Active list while in progress, then move it to Completed.
  - Also marks the Editor Kit Ark UI spec entry as superseded.
- [x] **T4.5** Record bundle size before and after in the final PR.
  - In the phase 4 PR description: `index-*.js` 921.68 kB (277.80 kB gzip) on `main` with Solid 1.9 + Ark → 787.76 kB (236.12 kB) after phase 1 → 852.42 kB (260.88 kB) on Solid 2.
