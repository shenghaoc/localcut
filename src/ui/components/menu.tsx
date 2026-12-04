import { createContext, createSignal, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { Popover, usePopoverContext, type PopoverPlacement } from './popover';

/**
 * Unstyled WAI-ARIA menu button on top of the native popover. Items are
 * focusable `menuitem`s with roving focus; `data-highlighted` marks the
 * focused item for styling.
 */

type FocusTarget = 'first' | 'last' | 'content';

interface MenuContextValue {
	select: (value: string) => void;
	setPendingFocus: (target: FocusTarget) => void;
	takePendingFocus: () => FocusTarget;
}

const MenuContext = createContext<MenuContextValue>();

function useMenuContext(part: string): MenuContextValue {
	const ctx = useContext(MenuContext);
	if (!ctx) throw new Error(`${part} must be used inside Menu.Root`);
	return ctx;
}

const ITEM_SELECTOR = '[role="menuitem"]:not([aria-disabled="true"])';

function enabledItems(content: HTMLElement): HTMLElement[] {
	return Array.from(content.querySelectorAll<HTMLElement>(ITEM_SELECTOR));
}

export interface MenuRootProps {
	onSelect?: (value: string) => void;
	placement?: PopoverPlacement;
	gutter?: number;
	children: JSX.Element;
}

function MenuRoot(props: MenuRootProps): JSX.Element {
	return (
		<Popover.Root placement={props.placement} gutter={props.gutter}>
			<MenuProvider onSelect={props.onSelect}>{props.children}</MenuProvider>
		</Popover.Root>
	);
}

function MenuProvider(props: {
	onSelect?: (value: string) => void;
	children: JSX.Element;
}): JSX.Element {
	const popover = usePopoverContext('Menu.Root');
	let pendingFocus: FocusTarget = 'content';
	const ctx: MenuContextValue = {
		select: (value) => {
			popover.setOpen(false);
			props.onSelect?.(value);
		},
		setPendingFocus: (target) => {
			pendingFocus = target;
		},
		takePendingFocus: () => {
			const target = pendingFocus;
			pendingFocus = 'content';
			return target;
		}
	};
	return <MenuContext value={ctx}>{props.children}</MenuContext>;
}

export interface MenuTriggerProps {
	class?: string;
	title?: string;
	'aria-label'?: string;
	disabled?: boolean;
	children: JSX.Element;
}

function MenuTrigger(props: MenuTriggerProps): JSX.Element {
	const menu = useMenuContext('Menu.Trigger');
	const popover = usePopoverContext('Menu.Trigger');
	return (
		<Popover.Trigger
			class={props.class}
			title={props.title}
			aria-label={props['aria-label']}
			disabled={props.disabled}
			haspopup="menu"
			onClick={(event) => {
				// Keyboard activation (Enter/Space) reports detail 0; APG moves focus
				// to the first item in that case, a pointer click focuses the menu.
				menu.setPendingFocus(event.detail === 0 ? 'first' : 'content');
			}}
			onKeyDown={(event) => {
				if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
				event.preventDefault();
				menu.setPendingFocus(event.key === 'ArrowDown' ? 'first' : 'last');
				if (!popover.open()) popover.setOpen(true);
			}}
		>
			{props.children}
		</Popover.Trigger>
	);
}

export interface MenuContentProps {
	class?: string;
	'aria-label'?: string;
	children: JSX.Element;
}

function MenuContent(props: MenuContentProps): JSX.Element {
	const menu = useMenuContext('Menu.Content');
	const popover = usePopoverContext('Menu.Content');

	const moveFocus = (content: HTMLElement, step: 1 | -1 | 'first' | 'last'): void => {
		const items = enabledItems(content);
		if (items.length === 0) return;
		let next: HTMLElement | undefined;
		if (step === 'first') next = items[0];
		else if (step === 'last') next = items[items.length - 1];
		else {
			const index = items.indexOf(document.activeElement as HTMLElement);
			const from = index < 0 ? (step === 1 ? -1 : 0) : index;
			next = items[(from + step + items.length) % items.length];
		}
		next?.focus({ preventScroll: true });
	};

	const onKeyDown = (event: KeyboardEvent): void => {
		const content = event.currentTarget as HTMLElement;
		switch (event.key) {
			case 'ArrowDown':
				event.preventDefault();
				moveFocus(content, 1);
				break;
			case 'ArrowUp':
				event.preventDefault();
				moveFocus(content, -1);
				break;
			case 'Home':
				event.preventDefault();
				moveFocus(content, 'first');
				break;
			case 'End':
				event.preventDefault();
				moveFocus(content, 'last');
				break;
			case 'Tab':
				// Menus are not in the Tab sequence: hide now (not after the state
				// update) so the default Tab action moves on from the trigger and
				// skips the hidden items.
				popover.focusTrigger();
				content.hidePopover();
				break;
		}
	};

	return (
		<Popover.Content
			class={props.class}
			role="menu"
			aria-label={props['aria-label']}
			initialFocus={(content) => {
				const target = menu.takePendingFocus();
				if (target === 'content') return content;
				const items = enabledItems(content);
				return (target === 'first' ? items[0] : items[items.length - 1]) ?? content;
			}}
			onKeyDown={onKeyDown}
			onPointerLeave={(event) => {
				const content = event.currentTarget as HTMLElement;
				if (content.contains(document.activeElement)) content.focus({ preventScroll: true });
			}}
		>
			{props.children}
		</Popover.Content>
	);
}

export interface MenuItemProps {
	value: string;
	disabled?: boolean;
	class?: string;
	children: JSX.Element;
}

function MenuItem(props: MenuItemProps): JSX.Element {
	const menu = useMenuContext('Menu.Item');
	const [highlighted, setHighlighted] = createSignal(false);
	const activate = (): void => {
		if (!props.disabled) menu.select(props.value);
	};
	return (
		<div
			role="menuitem"
			tabindex={-1}
			class={props.class}
			aria-disabled={props.disabled ? 'true' : undefined}
			data-disabled={props.disabled ? '' : undefined}
			data-highlighted={highlighted() ? '' : undefined}
			data-value={props.value}
			onFocus={() => setHighlighted(true)}
			onBlur={() => setHighlighted(false)}
			onPointerMove={(event) => {
				if (props.disabled) return;
				const item = event.currentTarget as HTMLElement;
				if (document.activeElement !== item) item.focus({ preventScroll: true });
			}}
			onClick={activate}
			onKeyDown={(event) => {
				if (event.key !== 'Enter' && event.key !== ' ') return;
				event.preventDefault();
				activate();
			}}
		>
			{props.children}
		</div>
	);
}

export interface MenuSeparatorProps {
	class?: string;
}

function MenuSeparator(props: MenuSeparatorProps): JSX.Element {
	return <hr class={props.class} />;
}

export const Menu = {
	Root: MenuRoot,
	Trigger: MenuTrigger,
	Content: MenuContent,
	Item: MenuItem,
	Separator: MenuSeparator
};
