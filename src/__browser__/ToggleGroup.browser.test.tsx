import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { userEvent } from 'vite-plus/test/browser';
import { render } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import '../global.css';
import { ToggleGroup } from '../ui/components/toggle-group';

const disposers: Array<() => void> = [];

afterEach(() => {
	for (const dispose of disposers) dispose();
	disposers.length = 0;
	document.body.innerHTML = '';
});

function mountGroup(options: { multiple: boolean; initial?: string[] }) {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const [value, setValue] = createSignal<string[]>(options.initial ?? []);
	const [beatDisabled, setBeatDisabled] = createSignal(false);
	const onValueChange = vi.fn((next: string[]) => setValue(next));
	disposers.push(
		render(
			() => (
				<div>
					<button type="button" class="before">
						Before
					</button>
					<ToggleGroup.Root
						value={value()}
						multiple={options.multiple}
						aria-label="Modes"
						onValueChange={onValueChange}
					>
						<ToggleGroup.Item value="snap" aria-label="Snap">
							Snap
						</ToggleGroup.Item>
						<ToggleGroup.Item value="beat" disabled={beatDisabled()}>
							Beat
						</ToggleGroup.Item>
						<ToggleGroup.Item value="grid">Grid</ToggleGroup.Item>
					</ToggleGroup.Root>
					<button type="button" class="after">
						After
					</button>
				</div>
			),
			container
		)
	);
	const item = (id: string) => container.querySelector<HTMLButtonElement>(`[data-value="${id}"]`)!;
	const tabStops = () =>
		Array.from(container.querySelectorAll<HTMLButtonElement>('[data-value]')).filter(
			(el) => el.tabIndex === 0
		);
	return { container, value, setValue, setBeatDisabled, onValueChange, item, tabStops };
}

describe('ToggleGroup primitive', () => {
	it('multiple: exposes aria-pressed and data-state and toggles values', async () => {
		const { container, item, onValueChange, value } = mountGroup({
			multiple: true,
			initial: ['snap']
		});
		const root = container.querySelector('[aria-label="Modes"]')!;
		expect(root.getAttribute('role')).toBe('group');
		expect(item('snap').getAttribute('aria-pressed')).toBe('true');
		expect(item('snap').dataset.state).toBe('on');
		expect(item('beat').getAttribute('aria-pressed')).toBe('false');
		expect(item('beat').dataset.state).toBe('off');

		await userEvent.click(item('beat'));
		expect(onValueChange).toHaveBeenLastCalledWith(['snap', 'beat']);
		expect(item('beat').dataset.state).toBe('on');

		await userEvent.click(item('snap'));
		expect(onValueChange).toHaveBeenLastCalledWith(['beat']);
		expect(value()).toEqual(['beat']);
		expect(item('snap').getAttribute('aria-pressed')).toBe('false');
	});

	it('single: uses radio semantics and replaces the pressed value', async () => {
		const { container, item, onValueChange } = mountGroup({ multiple: false, initial: ['snap'] });
		expect(container.querySelector('[aria-label="Modes"]')!.getAttribute('role')).toBe(
			'radiogroup'
		);
		expect(item('snap').getAttribute('role')).toBe('radio');
		expect(item('snap').getAttribute('aria-checked')).toBe('true');
		expect(item('snap').hasAttribute('aria-pressed')).toBe(false);

		await userEvent.click(item('grid'));
		expect(onValueChange).toHaveBeenLastCalledWith(['grid']);
		expect(item('grid').getAttribute('aria-checked')).toBe('true');
		expect(item('snap').getAttribute('aria-checked')).toBe('false');

		await userEvent.click(item('grid'));
		expect(onValueChange).toHaveBeenLastCalledWith([]);
	});

	it('keeps one Tab stop and moves focus with arrows, Home/End, skipping disabled items', async () => {
		const { container, item, tabStops, setBeatDisabled } = mountGroup({ multiple: true });
		expect(tabStops()).toEqual([item('snap')]);

		container.querySelector<HTMLButtonElement>('.before')!.focus();
		await userEvent.tab();
		expect(document.activeElement).toBe(item('snap'));
		await userEvent.keyboard('{ArrowRight}');
		expect(document.activeElement).toBe(item('beat'));
		expect(tabStops()).toEqual([item('beat')]);
		await userEvent.keyboard('{End}');
		expect(document.activeElement).toBe(item('grid'));
		await userEvent.keyboard('{ArrowRight}');
		expect(document.activeElement).toBe(item('snap'));
		await userEvent.keyboard('{ArrowLeft}');
		expect(document.activeElement).toBe(item('grid'));
		await userEvent.keyboard('{Home}');
		expect(document.activeElement).toBe(item('snap'));

		await userEvent.tab();
		expect(document.activeElement).toBe(container.querySelector('.after'));

		setBeatDisabled(true);
		item('snap').focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(document.activeElement).toBe(item('grid'));
	});

	it('falls back to the first enabled item when the last focused item becomes disabled', async () => {
		const { item, tabStops, setBeatDisabled } = mountGroup({ multiple: true });
		item('beat').focus();
		// Solid 2 stages signal writes until the microtask flush; drain them so
		// the synchronous DOM assertions below see the committed state.
		flush();
		expect(tabStops()).toEqual([item('beat')]);
		setBeatDisabled(true);
		flush();
		expect(tabStops()).toEqual([item('snap')]);
	});

	it('follows controlled value changes without reporting them', () => {
		const { item, setValue, onValueChange } = mountGroup({ multiple: true });
		setValue(['grid']);
		// Solid 2 stages signal writes until the microtask flush; drain them so
		// the synchronous DOM assertions below see the committed state.
		flush();
		expect(item('grid').dataset.state).toBe('on');
		expect(item('snap').dataset.state).toBe('off');
		expect(onValueChange).not.toHaveBeenCalled();
	});
});
