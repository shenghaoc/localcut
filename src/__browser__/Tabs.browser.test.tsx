import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { userEvent } from 'vite-plus/test/browser';
import { render } from '@solidjs/web';
import { createSignal, flush, For } from 'solid-js';
import '../global.css';
import { Tabs } from '../ui/components/tabs';

const disposers: Array<() => void> = [];

afterEach(() => {
	for (const dispose of disposers) dispose();
	disposers.length = 0;
	document.body.innerHTML = '';
});

const TABS = [
	{ id: 'one', label: 'One' },
	{ id: 'two', label: 'Two' },
	{ id: 'three', label: 'Three', disabled: true },
	{ id: 'four', label: 'Four' }
] as const;

function mountTabs(options: { initial?: string; ids?: boolean } = {}) {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const [value, setValue] = createSignal(options.initial ?? 'one');
	const onValueChange = vi.fn((next: string) => setValue(next));
	disposers.push(
		render(
			() => (
				<Tabs.Root
					class="root"
					value={value()}
					onValueChange={onValueChange}
					ids={
						options.ids ? { trigger: (tab) => `t-${tab}`, content: (tab) => `p-${tab}` } : undefined
					}
				>
					<Tabs.List aria-label="Test tabs">
						<For each={TABS}>
							{(tab) => (
								<Tabs.Trigger value={tab.id} disabled={'disabled' in tab}>
									{tab.label}
								</Tabs.Trigger>
							)}
						</For>
						<button type="button" class="extra">
							Extra
						</button>
					</Tabs.List>
					<For each={TABS}>
						{(tab) => (
							<Tabs.Content value={tab.id}>
								<button type="button">Panel {tab.label}</button>
							</Tabs.Content>
						)}
					</For>
				</Tabs.Root>
			),
			container
		)
	);
	const tab = (id: string) => container.querySelector<HTMLButtonElement>(`[data-value="${id}"]`)!;
	const panels = () => Array.from(container.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
	return { container, value, setValue, onValueChange, tab, panels };
}

describe('Tabs primitive', () => {
	it('wires WAI-ARIA roles, ids, roving tabindex, and mounts only the selected panel', () => {
		const { container, tab, panels } = mountTabs();
		const list = container.querySelector('[role="tablist"]')!;
		expect(list.getAttribute('aria-label')).toBe('Test tabs');
		expect(list.getAttribute('aria-orientation')).toBe('horizontal');

		expect(tab('one').getAttribute('role')).toBe('tab');
		expect(tab('one').getAttribute('aria-selected')).toBe('true');
		expect(tab('one').hasAttribute('data-selected')).toBe(true);
		expect(tab('one').tabIndex).toBe(0);
		expect(tab('two').getAttribute('aria-selected')).toBe('false');
		expect(tab('two').hasAttribute('data-selected')).toBe(false);
		expect(tab('two').tabIndex).toBe(-1);

		expect(panels()).toHaveLength(1);
		const [panel] = panels();
		expect(panel!.id).toBe(tab('one').getAttribute('aria-controls'));
		expect(panel!.getAttribute('aria-labelledby')).toBe(tab('one').id);
		expect(panel!.tabIndex).toBe(0);
		expect(panel!.textContent).toBe('Panel One');
	});

	it('honours caller-supplied element ids', () => {
		const { tab, panels } = mountTabs({ ids: true });
		expect(tab('one').id).toBe('t-one');
		expect(tab('one').getAttribute('aria-controls')).toBe('p-one');
		expect(panels()[0]!.id).toBe('p-one');
		expect(panels()[0]!.getAttribute('aria-labelledby')).toBe('t-one');
	});

	it('selects on click and reports through onValueChange', async () => {
		const { tab, panels, onValueChange } = mountTabs();
		await userEvent.click(tab('two'));
		expect(onValueChange).toHaveBeenCalledWith('two');
		expect(tab('two').getAttribute('aria-selected')).toBe('true');
		expect(panels().map((panel) => panel.textContent)).toEqual(['Panel Two']);

		await userEvent.click(tab('two'));
		expect(onValueChange).toHaveBeenCalledTimes(1);
	});

	it('moves focus and selection with arrows (wrapping, skipping disabled) and Home/End', async () => {
		const { tab, value } = mountTabs();
		tab('one').focus();
		await userEvent.keyboard('{ArrowRight}');
		expect(document.activeElement).toBe(tab('two'));
		expect(value()).toBe('two');
		await userEvent.keyboard('{ArrowRight}');
		expect(document.activeElement).toBe(tab('four'));
		expect(value()).toBe('four');
		await userEvent.keyboard('{ArrowRight}');
		expect(document.activeElement).toBe(tab('one'));
		await userEvent.keyboard('{ArrowLeft}');
		expect(document.activeElement).toBe(tab('four'));
		await userEvent.keyboard('{Home}');
		expect(document.activeElement).toBe(tab('one'));
		expect(value()).toBe('one');
		await userEvent.keyboard('{End}');
		expect(document.activeElement).toBe(tab('four'));
		expect(value()).toBe('four');
		expect(tab('four').tabIndex).toBe(0);
		expect(tab('one').tabIndex).toBe(-1);
	});

	it('ignores arrow keys on non-tab controls inside the list', async () => {
		const { container, value, onValueChange } = mountTabs();
		container.querySelector<HTMLButtonElement>('.extra')!.focus();
		await userEvent.keyboard('{ArrowRight}{Home}');
		expect(onValueChange).not.toHaveBeenCalled();
		expect(value()).toBe('one');
	});

	it('follows programmatic (controlled) value changes', () => {
		const { tab, panels, setValue, onValueChange } = mountTabs();
		setValue('four');
		// Solid 2 stages signal writes until the microtask flush; drain them so
		// the synchronous DOM assertions below see the committed state.
		flush();
		expect(tab('four').getAttribute('aria-selected')).toBe('true');
		expect(tab('one').getAttribute('aria-selected')).toBe('false');
		expect(panels().map((panel) => panel.textContent)).toEqual(['Panel Four']);
		expect(onValueChange).not.toHaveBeenCalled();
	});

	it('works uncontrolled from defaultValue', async () => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		disposers.push(
			render(
				() => (
					<Tabs.Root defaultValue="b">
						<Tabs.List>
							<Tabs.Trigger value="a">A</Tabs.Trigger>
							<Tabs.Trigger value="b">B</Tabs.Trigger>
						</Tabs.List>
						<Tabs.Content value="a">Panel A</Tabs.Content>
						<Tabs.Content value="b">Panel B</Tabs.Content>
					</Tabs.Root>
				),
				container
			)
		);
		expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('Panel B');
		await userEvent.click(container.querySelector<HTMLButtonElement>('[data-value="a"]')!);
		expect(container.querySelector('[role="tabpanel"]')?.textContent).toBe('Panel A');
	});
});
