import { createContext, createSignal, onCleanup, useContext } from 'solid-js';
import type { JSX } from '@solidjs/web';

/**
 * Unstyled toggle group: `aria-pressed` buttons (radio semantics when
 * single-select) with roving focus via Arrow keys and Home/End.
 * `data-state="on|off"` mirrors the pressed state for styling.
 */

interface ToggleGroupContextValue {
	pressed: (value: string) => boolean;
	toggle: (value: string) => void;
	multiple: () => boolean;
	tabStop: (value: string) => boolean;
	setFocused: (value: string) => void;
	register: (value: string, disabled: () => boolean) => void;
}

const ToggleGroupContext = createContext<ToggleGroupContextValue>();

function useToggleGroupContext(part: string): ToggleGroupContextValue {
	const ctx = useContext(ToggleGroupContext);
	if (!ctx) throw new Error(`${part} must be used inside ToggleGroup.Root`);
	return ctx;
}

const ITEM_SELECTOR = '[data-toggle-group-item]:not([disabled])';

interface RegisteredItem {
	readonly value: string;
	readonly disabled: () => boolean;
}

export interface ToggleGroupRootProps {
	/** Controlled pressed values. Leave undefined for an uncontrolled group. */
	value?: readonly string[];
	defaultValue?: readonly string[];
	onValueChange?: (value: string[]) => void;
	multiple?: boolean;
	class?: string;
	'aria-label'?: string;
	children: JSX.Element;
}

function ToggleGroupRoot(props: ToggleGroupRootProps): JSX.Element {
	const [uncontrolledValue, setUncontrolledValue] = createSignal(props.defaultValue ?? []);
	const [focused, setFocused] = createSignal<string | null>(null);
	// Render-order registry (plain array, not reactive state). Items are static
	// at every call site; "first enabled" only depends on earlier items, so it
	// is correct even while later items are still registering.
	const items: RegisteredItem[] = [];
	let rootEl: HTMLDivElement | undefined;

	const value = (): readonly string[] => props.value ?? uncontrolledValue();

	const ctx: ToggleGroupContextValue = {
		pressed: (item) => value().includes(item),
		toggle: (item) => {
			const current = value();
			const next = current.includes(item)
				? current.filter((entry) => entry !== item)
				: props.multiple
					? [...current, item]
					: [item];
			if (props.value === undefined) setUncontrolledValue(next);
			props.onValueChange?.(next);
		},
		multiple: () => props.multiple ?? false,
		tabStop: (item) => {
			// One enabled item is in the Tab sequence: the last focused one,
			// else the first enabled one.
			const last = focused();
			const lastEntry = items.find((entry) => entry.value === last);
			if (lastEntry && !lastEntry.disabled()) return lastEntry.value === item;
			return items.find((entry) => !entry.disabled())?.value === item;
		},
		setFocused,
		register: (item, disabled) => {
			const entry: RegisteredItem = { value: item, disabled };
			items.push(entry);
			onCleanup(() => {
				const index = items.indexOf(entry);
				if (index >= 0) items.splice(index, 1);
			});
		}
	};

	const onKeyDown = (event: KeyboardEvent): void => {
		if (!rootEl) return;
		const elements = Array.from(rootEl.querySelectorAll<HTMLElement>(ITEM_SELECTOR));
		const current = elements.findIndex((element) => element === event.target);
		if (current < 0) return;
		let next: HTMLElement | undefined;
		switch (event.key) {
			case 'ArrowRight':
			case 'ArrowDown':
				next = elements[(current + 1) % elements.length];
				break;
			case 'ArrowLeft':
			case 'ArrowUp':
				next = elements[(current - 1 + elements.length) % elements.length];
				break;
			case 'Home':
				next = elements[0];
				break;
			case 'End':
				next = elements[elements.length - 1];
				break;
			default:
				return;
		}
		event.preventDefault();
		next?.focus();
	};

	return (
		<ToggleGroupContext value={ctx}>
			<div
				ref={(node) => {
					rootEl = node;
				}}
				role={props.multiple ? 'group' : 'radiogroup'}
				class={props.class}
				aria-label={props['aria-label']}
				data-orientation="horizontal"
				onKeyDown={onKeyDown}
			>
				{props.children}
			</div>
		</ToggleGroupContext>
	);
}

export interface ToggleGroupItemProps {
	value: string;
	class?: string;
	disabled?: boolean;
	title?: string;
	'aria-label'?: string;
	children: JSX.Element;
}

function ToggleGroupItem(props: ToggleGroupItemProps): JSX.Element {
	const ctx = useToggleGroupContext('ToggleGroup.Item');
	// oxlint-disable-next-line solid/reactivity -- item values are static at every call site
	ctx.register(props.value, () => props.disabled ?? false);
	const pressed = (): boolean => ctx.pressed(props.value);
	return (
		<button
			type="button"
			class={props.class}
			disabled={props.disabled}
			title={props.title}
			aria-label={props['aria-label']}
			role={ctx.multiple() ? undefined : 'radio'}
			aria-pressed={ctx.multiple() ? (pressed() ? 'true' : 'false') : undefined}
			aria-checked={ctx.multiple() ? undefined : pressed() ? 'true' : 'false'}
			tabindex={ctx.tabStop(props.value) ? 0 : -1}
			data-state={pressed() ? 'on' : 'off'}
			data-disabled={props.disabled ? '' : undefined}
			data-value={props.value}
			data-toggle-group-item=""
			onFocus={() => ctx.setFocused(props.value)}
			onClick={() => ctx.toggle(props.value)}
		>
			{props.children}
		</button>
	);
}

export const ToggleGroup = {
	Root: ToggleGroupRoot,
	Item: ToggleGroupItem
};
