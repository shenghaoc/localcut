---
name: solid-patterns
description: Solid 2 conventions for LocalCut main-thread UI. Use when editing src/ui/, wiring worker commands, or implementing reactive timeline/inspector controls.
metadata:
  version: "2.0.0"
---

# Solid Patterns — LocalCut

This project uses Solid 2 (`solid-js` + `@solidjs/web`) on the **main thread only**. All media work lives in `src/engine/worker.ts`.

## Rules

1. **No media on main** — never import `mediabunny`, hold `VideoFrame`, or touch WebGPU from `src/ui/`.
2. **Clock from SAB** — use `createSharedClock()`; poll in rAF; do not `postMessage` per-frame time updates from worker to UI.
3. **Commands to worker** — use `worker-bridge.ts` typed `send()`; debounce inspector slider changes.
4. **Signals for UI state** — `createSignal` for metadata, import status, errors; worker owns playback truth in SAB.
5. **Canvas transfer once** — `PreviewCanvas` calls `transferControlToOffscreen()` on mount only; main never draws to it again.
6. **Cleanup** — `onCleanup` in a component body, or return the cleanup from an effect callback or `onSettled`, for rAF loops, workers and window event listeners (`App.tsx` drag/drop). `onCleanup` inside an effect callback never runs.
7. **Show keyed** — use `keyed` on `<Show>` when narrowing nullable object props (see `Inspector.tsx`).
8. **No meta-framework** — plain Solid + Vite; no SolidStart/router unless explicitly specced.
9. **Imports** — `render`, `Portal` and the DOM `JSX` types come from `@solidjs/web`; `createStore` comes from `solid-js`; icons come from `@lucide/solid`.

## Solid 2 reactivity

### Split effects

`createEffect(compute, effect)`. The compute tracks; the effect does the work and returns its cleanup. Effects do not dedupe, so put a memo in front when only a change should fire.

```typescript
createEffect(
  () => props.open && !embedded(),
  (focusPanel) => {
    if (!focusPanel) return;
    const frame = requestAnimationFrame(() => panelRef?.focus());
    return () => cancelAnimationFrame(frame);
  }
);
```

Signals read inside the effect callback (including inside helpers it calls) are not tracked, and dev warns `STRICT_READ_UNTRACKED`. Move those reads into the compute. An imperative action shared with a click handler may wrap its one-shot reads in `untrack()`, with a comment.

### No writes in owned scopes

Component bodies, memos and effect computes must not write signals (dev throws `REACTIVE_WRITE_IN_OWNED_SCOPE`). A controller `subscribe()` that emits at once belongs in `onSettled`:

```typescript
onSettled(() => controller.subscribe(setState)); // returns the unsubscribe
```

### Derive, don't copy

An effect that copies props into a signal tears (`EFFECT_RELAY_TEAR`) or writes its own source (`EFFECT_WRITES_OWN_SOURCE`). Use a function-form `createSignal`: it recomputes when its inputs change, with `prev` as the current value, and local edits write it directly in between.

```typescript
const [draftText, setDraftText] = createSignal(() => activeSegment()?.text ?? '');
```

A compute that short-circuits on `prev` stops tracking the inputs it skips. Read every input first. If a value is a pure function of other state, normalize it at read instead (see `rangeEnd` in `ExportDialog.tsx`).

### Write staging

Setters apply at the microtask flush. A read right after a write returns the old value, and delegated event handlers do not flush synchronously. After an `await`, earlier writes have flushed.

- Pass the new value along (see the explicit `probe` argument to `sendInit` in `App.tsx`).
- Or decide inside a functional setter or store draft setter, which sees earlier writes in the same flush.
- Use `flush()` only at a true imperative boundary, with a comment saying why. Browser tests call it before asserting after a setter, focus change or dispatched event.

### Lists

- `<For>` keys by reference. Lists of worker-snapshot objects are rebuilt on every update, so key them by id: `<For each={tracks} keyed={(track) => track.id}>`. The children then receive accessors (`track().name`).
- `<For keyed={false}>` replaces `<Index>`.
- Flow-control callbacks (`<Show>`, `<For>`) are owners, not tracking scopes. Read their accessors inside JSX.

## Worker communication

```typescript
// UI sends intent
bridge.send({ type: 'seek', time: seconds });

// UI receives low-frequency state only
// { type: 'import-complete', metadata }, progress, errors
// NOT per-frame video frames or clock ticks
```

## File placement

| Concern | Location |
|---------|----------|
| Layout, panels | `src/ui/*.tsx` |
| UI primitives (popover, tabs, toggle-group, menu) | `src/ui/components/` |
| Clock | `src/ui/clock.ts` |
| Protocol types | `src/protocol.ts` |
| Decode, GPU, export | `src/engine/*` |

## Diagnostics

The dev build prints coded Solid diagnostics (`STRICT_READ_UNTRACKED`, `REACTIVE_WRITE_IN_OWNED_SCOPE`, `EFFECT_RELAY_TEAR`, `EFFECT_WRITES_OWN_SOURCE`, `UNSTABLE_LIST_IDENTITY`, `REACTIVITY_HALTED`). Each links to a repair guide; the local copy is `node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`. The app should run with none.
