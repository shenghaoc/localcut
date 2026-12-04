# Design: Solid 2.0 Migration

## 0 — Decision gate: Ark UI

Ark UI has no Solid 2 build (checked 2026-12-04: `@ark-ui/solid@5.40.1` latest,
`6.0.0-next.0` from 2026-10-06; both import `solid-js/web` + `solid-js/store`,
which `solid-js@2` no longer exports). A Vite alias/shim to fake those paths is
rejected: Ark and `@zag-js/solid` also rely on Solid 1 runtime semantics
(single-arg `createEffect`, `mergeProps`/`splitProps`, synchronous writes) that
a shim cannot reproduce safely.

| Option | Cost | Risk |
| --- | --- | --- |
| **A. Replace Ark with in-house primitives (recommended)** | 4 small components, 9 call sites, 1 test | Re-owning a11y behaviour; mitigated by browser tests |
| B. Defer the whole migration until Ark ships Solid 2 | none now | Unknown date; stays on 1.9 |

Usage is narrow (Popover, Tabs, ToggleGroup, Menu — no Dialog, Select,
Combobox, etc.) and the app is Chromium-first, so the native Popover API and CSS
anchor positioning cover the hard parts (top layer, light dismiss, placement).
**Proceed with A** unless the owner says otherwise. Option A can land on Solid
1.9 first (phase 1 below), which de-risks the version bump itself.

## 1 — Phasing

Each phase is its own PR and leaves `vp run check` green.

1. **Ark exit on Solid 1.9** — build primitives, migrate call sites, delete
   `@ark-ui/solid`. Behaviour-neutral; reviewable in isolation.
2. **Toolchain + mechanical rewrite** — deps, configs, imports, lucide swap,
   template forms, split effects, `onSettled`, store setters. App compiles and
   runs on Solid 2.
3. **Semantic audit** — write-staging audit, `untrack` review, zero-diagnostics
   pass, browser-test flush fixes.
4. **Docs + steering.**

Phases 2 and 3 can share a PR if phase 2 alone leaves tests red; do not merge a
red phase 2.

## 2 — Toolchain

```jsonc
// package.json (deltas)
"dependencies": {
  "solid-js": "^2.0.4",
  "@solidjs/web": "^2.0.4",
  "@lucide/solid": "^1.87.0"
  // remove: "@ark-ui/solid", "lucide-solid"
},
"devDependencies": {
  "@solidjs/vite-plugin": "^3.0.1",
  "eslint-plugin-solid": "^0.20.1"
  // remove: "vite-plugin-solid"
}
```

- `vite.config.ts` / `vitest.browser.config.ts`: `import solid from '@solidjs/vite-plugin'`.
- Browser Vitest: the new plugin no longer injects a test environment; browser
  mode doesn't need one, but confirm the `development`/`browser` resolve
  conditions so tests load `@solidjs/web`'s dev build (diagnostics on).
- **Vite+ check first**: `@solidjs/vite-plugin` peers `vite ^8 || ^9` and lists
  `@babel/core`, `@solidjs/babel-plugin` as peers. Confirm vite-plus-core 1.1.0
  reports a compatible version; if not, stop and raise it — don't override
  peer rules blindly.
- `eslint-plugin-solid` lint block in `vite.config.ts`: re-check `solid/imports`
  (may flag `@solidjs/web`), `solid/reactivity` (models Solid 1 effects;
  expect false positives on split effects), `solid/prefer-for`. Downgrade or
  disable only with a comment citing the specific false positive.

## 3 — Primitive layer (`src/ui/components/`)

All controlled-capable, unstyled, exposing `data-state`/`data-selected`/`data-highlighted`
so existing CSS selectors are ported 1:1 (map Ark's `data-scope`/`data-part`
selectors used in `global.css` to the new attributes in the same PR).

### popover.tsx
- `Popover.Root { open?, onOpenChange?, modal? }`, `Trigger`, `Content`, `CloseTrigger`. `Positioner` disappears.
- Content is `<div popover="auto">` (or `"manual"` when `modal`); trigger gets
  `popovertarget`-equivalent wiring via `showPopover({ source })` so the
  browser handles top layer, light dismiss and Escape.
- Placement via CSS anchor positioning (`anchor-name` on trigger,
  `position-anchor` + `position-area` + `position-try-fallbacks` on content).
  Map the six existing `positioning=` props to `placement` presets.
- Sync `toggle` event → `onOpenChange`; restore focus to trigger on close.
- The five existing `<Portal>` wrappers around popover content become
  unnecessary (top layer); remove them.

### tabs.tsx
- `Tabs.Root { value, onValueChange }`, `List`, `Trigger`, `Content`.
- WAI-ARIA Tabs: roving `tabindex`, Arrow/Home/End, automatic activation,
  `aria-controls`/`aria-labelledby` via `createUniqueId`.
- App keeps owning `activeSideRailTab` (programmatic switches from clip
  selection, captions messages, retake flow must still work — see the old
  editor-kit spec T4.4).

### toggle-group.tsx
- `ToggleGroup.Root { value: string[], onValueChange, multiple? }`, `Item`.
- Buttons with `aria-pressed`, roving focus.

### menu.tsx
- `Menu.Root`, `Trigger`, `Content`, `Item { onSelect }`, `Separator`.
- Menu-button pattern on a `popover="auto"` surface; Arrow/Home/End,
  Enter/Space activates and closes, Escape closes and restores focus.

### Tests
One `*.browser.test.tsx` per primitive covering keyboard, focus restore,
controlled state, outside dismiss. Rewrite `SideRailTabs.browser.test.tsx`
against the new Tabs.

## 4 — Mechanical rewrite map

| Solid 1 (here) | Solid 2 | Sites |
| --- | --- | --- |
| `import { render, Portal } from 'solid-js/web'` | `from '@solidjs/web'` | 18 |
| `import { createStore } from 'solid-js/store'` | `from 'solid-js'` | 1 |
| `lucide-solid` | `@lucide/solid` | 28 |
| `classList={{…}}` | `class={[base, {…}]}` | 7 / 5 files |
| `splitProps(props, [...])` | `omit(props, ...)` + direct `props.x` reads | button.tsx |
| `<Index each>{(item, i) => …}` | `<For each keyed={false}>{(item, i) => …}` — `item` accessor, `i` number | AutoZoomPanel |
| `<ErrorBoundary fallback={(err, reset)=>…}>` | `<Errored fallback={(err, reset)=>…}>` — `err` is an accessor | ui/ErrorBoundary.tsx |
| `onMount(fn)` | `onSettled(fn)` | 12 |
| `createComputed(() => setDraft(...))` | `const [draft, setDraft] = createSignal(() => seed())` | CaptionStyleInspector |

### ConvertPage store setters
```ts
// before
setJobs((job) => job.id === id, patch);
setJobs((list) => [...list, ...added]);
setJobs((j) => j.status === 'ready', { status: 'queued', error: null });
setJobs((list) => list.filter((j) => j.id !== id));
// after (draft setters)
setJobs((d) => { const j = d.find((x) => x.id === id); if (j) Object.assign(j, patch); });
setJobs((d) => { d.push(...added); });
setJobs((d) => { for (const j of d) if (j.status === 'ready') { j.status = 'queued'; j.error = null; } });
setJobs((d) => d.filter((j) => j.id !== id)); // returning a new array replaces
```

## 5 — Effects

Pattern for all 50 sites:

```ts
// before
createEffect(on([coverFrame, workerReady], ([cover, ready]) => { … }));
// after
createEffect(
  () => [coverFrame(), workerReady()] as const,
  ([cover, ready]) => { …; return () => {/* cleanup if any */}; }
);
// before: createEffect(on(src, fn, { defer: true }))
// after:  createEffect(() => src(), fn, { defer: true })
```

Rules for implementers:
- Compute reads only; return plain values (pull store fields out here — don't pass the proxy through).
- All writes, `bridge.send`, DOM work, and timers go in the effect fn.
- `onCleanup` inside an effect body → return it from the effect fn.
- Highest-density files, in order: `App.tsx` (8 effects, 6117 lines), `Inspector.tsx` (7), `RecordPanel.tsx` (6), `ExportDialog.tsx` (6). Do these as separate commits.

## 6 — Write-staging audit (the real risk)

In Solid 2 `setX(v); x()` returns the **old** value until the microtask flush.
TypeScript won't catch this and the old tests may only catch some of it.

Procedure per UI file:
1. Find handlers/functions containing a setter call followed later in the
   same synchronous block by a read of that signal or any memo derived from
   it (heuristic: `rg -n "set[A-Z]\w*\(" src/ui src/features` then inspect
   each function body).
2. Fix by reusing the local value (preferred) or restructuring. Use `flush()`
   only at true imperative edges (e.g. before measuring DOM layout after a
   state change) and comment why.
3. Pay special attention to: worker `onmessage` dispatch in `App.tsx`
   (state set then `bridge.send` built from signals), `ExportDialog` range
   seeding, `RecordPanel` session transitions, `TranscriptPanel` selection.
4. Writes in component bodies or memos now throw in dev — fix by moving
   into handlers/effects or turning them into memos.

## 7 — Verification

- `vp run check`, `vp run test:browser`, `vp run test:e2e`.
- Manual smoke on Chromium (dev build, console open): import a clip → play/scrub
  (rAF clock), split/trim, open every popover (Export, Bundle, Interchange,
  Media details, command search), switch side-rail tabs by mouse and keyboard,
  timeline toggle groups, application menu, captions style inspector edits,
  render queue, Convert page batch, Record panel + Document PiP strip buttons,
  `/docs` navigation, error boundary (force a throw). Expect zero Solid
  diagnostics.
- Limited tier (non-isolated) still boots to the limited shell.
- Record bundle size before/after in the PR description.
