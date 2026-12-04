import { createContext, createSignal, createUniqueId, Show, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

/**
 * Unstyled WAI-ARIA tabs (horizontal): roving tabindex, ArrowLeft/ArrowRight
 * with wrap, Home/End, automatic activation. Panels mount only while
 * selected.
 */

interface TabsContextValue {
	value: () => string;
	select: (value: string) => void;
	triggerId: (value: string) => string;
	contentId: (value: string) => string;
}

const TabsContext = createContext<TabsContextValue>();

function useTabsContext(part: string): TabsContextValue {
	const ctx = useContext(TabsContext);
	if (!ctx) throw new Error(`${part} must be used inside Tabs.Root`);
	return ctx;
}

export interface TabsRootProps {
	/** Controlled selected value. Leave undefined for uncontrolled tabs. */
	value?: string;
	defaultValue?: string;
	onValueChange?: (value: string) => void;
	/** Element id builders, for callers that link to triggers or panels by id. */
	ids?: {
		trigger?: (value: string) => string;
		content?: (value: string) => string;
	};
	class?: string;
	children: JSX.Element;
}

function TabsRoot(props: TabsRootProps): JSX.Element {
	const id = createUniqueId();
	const [uncontrolledValue, setUncontrolledValue] = createSignal(props.defaultValue ?? '');
	const ctx: TabsContextValue = {
		value: () => props.value ?? uncontrolledValue(),
		select: (value) => {
			if (props.value === undefined) setUncontrolledValue(value);
			props.onValueChange?.(value);
		},
		triggerId: (value) => props.ids?.trigger?.(value) ?? `tabs-${id}-trigger-${value}`,
		contentId: (value) => props.ids?.content?.(value) ?? `tabs-${id}-content-${value}`
	};
	return (
		<TabsContext value={ctx}>
			<div class={props.class} data-orientation="horizontal">
				{props.children}
			</div>
		</TabsContext>
	);
}

export interface TabsListProps {
	class?: string;
	'aria-label'?: string;
	children: JSX.Element;
}

function TabsList(props: TabsListProps): JSX.Element {
	const ctx = useTabsContext('Tabs.List');
	const onKeyDown = (event: KeyboardEvent): void => {
		const list = event.currentTarget as HTMLElement;
		const tabs = Array.from(
			list.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])')
		);
		// Other controls may share the list (the rail's collapse button).
		const current = tabs.findIndex((tab) => tab === event.target);
		if (current < 0) return;
		let next: HTMLButtonElement | undefined;
		switch (event.key) {
			case 'ArrowRight':
				next = tabs[(current + 1 + tabs.length) % tabs.length];
				break;
			case 'ArrowLeft':
				next = tabs[(current - 1 + tabs.length) % tabs.length];
				break;
			case 'Home':
				next = tabs[0];
				break;
			case 'End':
				next = tabs[tabs.length - 1];
				break;
			default:
				return;
		}
		event.preventDefault();
		if (!next) return;
		next.focus();
		const value = next.dataset.value;
		if (value !== undefined && value !== ctx.value()) ctx.select(value);
	};
	return (
		<div
			role="tablist"
			aria-orientation="horizontal"
			class={props.class}
			aria-label={props['aria-label']}
			data-orientation="horizontal"
			onKeyDown={onKeyDown}
		>
			{props.children}
		</div>
	);
}

export interface TabsTriggerProps {
	value: string;
	class?: string;
	disabled?: boolean;
	children: JSX.Element;
}

function TabsTrigger(props: TabsTriggerProps): JSX.Element {
	const ctx = useTabsContext('Tabs.Trigger');
	const selected = (): boolean => ctx.value() === props.value;
	return (
		<button
			type="button"
			role="tab"
			id={ctx.triggerId(props.value)}
			class={props.class}
			disabled={props.disabled}
			tabindex={selected() ? 0 : -1}
			aria-selected={selected() ? 'true' : 'false'}
			aria-controls={ctx.contentId(props.value)}
			data-selected={selected() ? '' : undefined}
			data-value={props.value}
			data-orientation="horizontal"
			onClick={() => {
				if (!selected()) ctx.select(props.value);
			}}
		>
			{props.children}
		</button>
	);
}

export interface TabsContentProps {
	value: string;
	class?: string;
	children: JSX.Element;
}

function TabsContent(props: TabsContentProps): JSX.Element {
	const ctx = useTabsContext('Tabs.Content');
	return (
		<Show when={ctx.value() === props.value}>
			<div
				role="tabpanel"
				id={ctx.contentId(props.value)}
				class={props.class}
				tabindex={0}
				aria-labelledby={ctx.triggerId(props.value)}
				data-orientation="horizontal"
			>
				{props.children}
			</div>
		</Show>
	);
}

export const Tabs = {
	Root: TabsRoot,
	List: TabsList,
	Trigger: TabsTrigger,
	Content: TabsContent
};
