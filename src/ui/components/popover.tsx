import { createContext, createEffect, createSignal, createUniqueId, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

/**
 * Unstyled popover built on the native Popover API (top layer, light dismiss,
 * Escape) and CSS anchor positioning. Placement CSS lives in `global.css`
 * under `.ui-popover[data-placement]`.
 */

export type PopoverPlacement = 'bottom-start' | 'bottom-end' | 'right-start';

const TABBABLE =
	'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function firstTabbable(container: HTMLElement): HTMLElement | null {
	for (const el of container.querySelectorAll<HTMLElement>(TABBABLE)) {
		if (el.checkVisibility()) return el;
	}
	return null;
}

function tabbables(container: HTMLElement): HTMLElement[] {
	return Array.from(container.querySelectorAll<HTMLElement>(TABBABLE)).filter((el) =>
		el.checkVisibility()
	);
}

export interface PopoverContextValue {
	readonly triggerId: string;
	readonly contentId: string;
	readonly anchorName: string;
	open: () => boolean;
	setOpen: (next: boolean) => void;
	placement: () => PopoverPlacement;
	gutter: () => number;
	modal: () => boolean;
	trigger: () => HTMLButtonElement | undefined;
	setTrigger: (el: HTMLButtonElement) => void;
	focusTrigger: () => void;
}

const PopoverContext = createContext<PopoverContextValue>();

export function usePopoverContext(part: string): PopoverContextValue {
	const ctx = useContext(PopoverContext);
	if (!ctx) throw new Error(`${part} must be used inside Popover.Root`);
	return ctx;
}

export interface PopoverRootProps {
	/** Controlled open state. Leave undefined for an uncontrolled popover. */
	open?: boolean;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	placement?: PopoverPlacement;
	/** Gap between trigger and content in px. */
	gutter?: number;
	/** Modal popovers ignore outside clicks and trap Tab; Escape still closes. */
	modal?: boolean;
	children: JSX.Element;
}

function PopoverRoot(props: PopoverRootProps): JSX.Element {
	const id = createUniqueId();
	const [uncontrolledOpen, setUncontrolledOpen] = createSignal(props.defaultOpen ?? false);
	let triggerEl: HTMLButtonElement | undefined;

	const open = (): boolean => props.open ?? uncontrolledOpen();
	const ctx: PopoverContextValue = {
		triggerId: `popover-${id}-trigger`,
		contentId: `popover-${id}-content`,
		anchorName: `--popover-${id}`,
		open,
		setOpen: (next) => {
			if (props.open === undefined) setUncontrolledOpen(next);
			props.onOpenChange?.(next);
		},
		placement: () => props.placement ?? 'bottom-start',
		gutter: () => props.gutter ?? 8,
		modal: () => props.modal ?? false,
		trigger: () => triggerEl,
		setTrigger: (el) => {
			triggerEl = el;
		},
		focusTrigger: () => {
			if (triggerEl?.isConnected && !triggerEl.disabled) triggerEl.focus({ preventScroll: true });
		}
	};

	return <PopoverContext value={ctx}>{props.children}</PopoverContext>;
}

export interface PopoverTriggerProps {
	class?: string;
	title?: string;
	'aria-label'?: string;
	disabled?: boolean;
	/** Overrides `aria-haspopup`; menus pass `menu`. */
	haspopup?: 'dialog' | 'menu';
	onClick?: (event: MouseEvent) => void;
	onKeyDown?: (event: KeyboardEvent) => void;
	children: JSX.Element;
}

function PopoverTrigger(props: PopoverTriggerProps): JSX.Element {
	const ctx = usePopoverContext('Popover.Trigger');
	return (
		<button
			ref={ctx.setTrigger}
			type="button"
			id={ctx.triggerId}
			class={props.class}
			title={props.title}
			aria-label={props['aria-label']}
			disabled={props.disabled}
			// The declarative invoker lets the browser treat the trigger as part of
			// the popover for light dismiss, so clicking it while open closes once.
			popovertarget={ctx.contentId}
			aria-haspopup={props.haspopup ?? 'dialog'}
			aria-expanded={ctx.open() ? 'true' : 'false'}
			aria-controls={ctx.contentId}
			data-state={ctx.open() ? 'open' : 'closed'}
			data-popover-trigger=""
			style={{ '--popover-anchor': ctx.anchorName }}
			onClick={(event) => props.onClick?.(event)}
			onKeyDown={(event) => props.onKeyDown?.(event)}
		>
			{props.children}
		</button>
	);
}

export interface PopoverContentProps {
	class?: string;
	role?: 'dialog' | 'menu';
	'aria-label'?: string;
	/** Element to focus after opening; defaults to the first tabbable descendant. */
	initialFocus?: (content: HTMLElement) => HTMLElement | null;
	onKeyDown?: (event: KeyboardEvent) => void;
	onPointerLeave?: (event: PointerEvent) => void;
	children: JSX.Element;
}

function PopoverContent(props: PopoverContentProps): JSX.Element {
	const ctx = usePopoverContext('Popover.Content');
	let el: HTMLDivElement | undefined;
	let restoreFocusOnClose = false;
	// A reconcile re-show (controlled parent refused a light dismiss) must not
	// pull focus away from wherever the user just clicked.
	let suppressInitialFocus = false;

	const shown = (): boolean => el?.matches(':popover-open') ?? false;
	const sync = (open: boolean): void => {
		if (!el?.isConnected) return;
		if (open && !shown()) el.showPopover({ source: ctx.trigger() });
		else if (!open && shown()) el.hidePopover();
	};

	createEffect(
		() => ctx.open(),
		(open) => sync(open)
	);

	const focusInitial = (): void => {
		if (!el) return;
		const target = props.initialFocus ? props.initialFocus(el) : firstTabbable(el);
		(target ?? el).focus({ preventScroll: true });
	};

	const onBeforeToggle = (event: ToggleEvent): void => {
		if (event.newState === 'closed') {
			restoreFocusOnClose = el?.contains(document.activeElement) ?? false;
		}
	};

	const onToggle = (event: ToggleEvent): void => {
		const nowOpen = event.newState === 'open';
		if (nowOpen) {
			if (!suppressInitialFocus) focusInitial();
		} else {
			const active = document.activeElement;
			if (restoreFocusOnClose || active === null || active === document.body) ctx.focusTrigger();
		}
		restoreFocusOnClose = false;
		suppressInitialFocus = false;
		if (nowOpen !== ctx.open()) ctx.setOpen(nowOpen);
		// A controlled parent may refuse the change (e.g. no closing mid-export);
		// re-apply its state once its own update has run.
		queueMicrotask(() => {
			const want = ctx.open();
			if (want !== shown()) {
				suppressInitialFocus = want;
				sync(want);
			}
		});
	};

	const onKeyDown = (event: KeyboardEvent): void => {
		props.onKeyDown?.(event);
		if (event.defaultPrevented || !ctx.modal() || !el) return;
		// Manual (modal) popovers get no native Escape or light dismiss.
		if (event.key === 'Escape') {
			event.preventDefault();
			ctx.setOpen(false);
			return;
		}
		if (event.key === 'Tab') {
			const items = tabbables(el);
			const first = items[0];
			const last = items[items.length - 1];
			if (!first || !last) {
				event.preventDefault();
				return;
			}
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}
	};

	return (
		<div
			ref={(node) => {
				el = node;
			}}
			id={ctx.contentId}
			class={props.class ? `ui-popover ${props.class}` : 'ui-popover'}
			popover={ctx.modal() ? 'manual' : 'auto'}
			role={props.role ?? 'dialog'}
			aria-label={props['aria-label']}
			aria-modal={ctx.modal() ? 'true' : undefined}
			tabindex={-1}
			data-state={ctx.open() ? 'open' : 'closed'}
			data-placement={ctx.placement()}
			style={{ '--popover-anchor': ctx.anchorName, '--popover-gutter': `${ctx.gutter()}px` }}
			onBeforeToggle={onBeforeToggle}
			onToggle={onToggle}
			onKeyDown={onKeyDown}
			onPointerLeave={(event) => props.onPointerLeave?.(event)}
		>
			{props.children}
		</div>
	);
}

export interface PopoverCloseTriggerProps {
	class?: string;
	title?: string;
	'aria-label'?: string;
	disabled?: boolean;
	children: JSX.Element;
}

function PopoverCloseTrigger(props: PopoverCloseTriggerProps): JSX.Element {
	const ctx = usePopoverContext('Popover.CloseTrigger');
	return (
		<button
			type="button"
			class={props.class}
			title={props.title}
			aria-label={props['aria-label']}
			disabled={props.disabled}
			onClick={() => ctx.setOpen(false)}
		>
			{props.children}
		</button>
	);
}

export const Popover = {
	Root: PopoverRoot,
	Trigger: PopoverTrigger,
	Content: PopoverContent,
	CloseTrigger: PopoverCloseTrigger
};
