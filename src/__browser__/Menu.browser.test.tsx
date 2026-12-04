import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { userEvent } from 'vite-plus/test/browser';
import { render } from 'solid-js/web';
import '../global.css';
import { Menu } from '../ui/components/menu';

const disposers: Array<() => void> = [];

afterEach(() => {
	for (const dispose of disposers) dispose();
	disposers.length = 0;
	document.body.innerHTML = '';
});

function mountMenu(onSelect: (value: string) => void) {
	const container = document.createElement('div');
	container.style.padding = '40px';
	document.body.appendChild(container);
	disposers.push(
		render(
			() => (
				<div>
					<p class="outside">Outside</p>
					<Menu.Root onSelect={onSelect} placement="bottom-start">
						<Menu.Trigger class="menu-trigger">File</Menu.Trigger>
						<Menu.Content class="panel">
							<Menu.Item value="open">Open</Menu.Item>
							<Menu.Item value="save" disabled>
								Save
							</Menu.Item>
							<Menu.Separator class="sep" />
							<Menu.Item value="export">Export</Menu.Item>
							<Menu.Item value="close">Close</Menu.Item>
						</Menu.Content>
					</Menu.Root>
					<button type="button" class="after">
						After
					</button>
				</div>
			),
			container
		)
	);
	const trigger = container.querySelector<HTMLButtonElement>('.menu-trigger')!;
	const content = container.querySelector<HTMLElement>('[role="menu"]')!;
	const item = (value: string) => content.querySelector<HTMLElement>(`[data-value="${value}"]`)!;
	return { container, trigger, content, item };
}

const isOpen = (content: HTMLElement): boolean => content.matches(':popover-open');

describe('Menu primitive', () => {
	it('exposes menu-button ARIA and focuses the menu on pointer open without highlighting', async () => {
		const { trigger, content, item } = mountMenu(vi.fn());
		expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
		expect(item('open').getAttribute('role')).toBe('menuitem');
		expect(item('save').getAttribute('aria-disabled')).toBe('true');
		expect(item('save').hasAttribute('data-disabled')).toBe(true);
		expect(content.querySelector('hr.sep')).not.toBeNull();

		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		expect(trigger.dataset.state).toBe('open');
		await vi.waitFor(() => expect(document.activeElement).toBe(content));
		expect(content.querySelector('[data-highlighted]')).toBeNull();
	});

	it('moves focus with arrows (skipping disabled items, wrapping) and Home/End', async () => {
		const { trigger, content, item } = mountMenu(vi.fn());
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(document.activeElement).toBe(content));

		await userEvent.keyboard('{ArrowDown}');
		expect(document.activeElement).toBe(item('open'));
		expect(item('open').hasAttribute('data-highlighted')).toBe(true);
		await userEvent.keyboard('{ArrowDown}');
		expect(document.activeElement).toBe(item('export'));
		expect(item('open').hasAttribute('data-highlighted')).toBe(false);
		await userEvent.keyboard('{ArrowDown}{ArrowDown}');
		expect(document.activeElement).toBe(item('open'));
		await userEvent.keyboard('{ArrowUp}');
		expect(document.activeElement).toBe(item('close'));
		await userEvent.keyboard('{Home}');
		expect(document.activeElement).toBe(item('open'));
		await userEvent.keyboard('{End}');
		expect(document.activeElement).toBe(item('close'));
	});

	it('opens from the keyboard onto the first or last item', async () => {
		const { trigger, content, item } = mountMenu(vi.fn());
		trigger.focus();
		await userEvent.keyboard('{Enter}');
		await vi.waitFor(() => expect(document.activeElement).toBe(item('open')));

		await userEvent.keyboard('{Escape}');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

		await userEvent.keyboard('{ArrowUp}');
		await vi.waitFor(() => expect(document.activeElement).toBe(item('close')));
		await userEvent.keyboard('{Escape}');
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

		await userEvent.keyboard('{ArrowDown}');
		await vi.waitFor(() => expect(document.activeElement).toBe(item('open')));
	});

	it('activates with Enter or Space, closes, and restores focus to the trigger', async () => {
		const onSelect = vi.fn();
		const { trigger, content, item } = mountMenu(onSelect);
		trigger.focus();
		await userEvent.keyboard('{ArrowDown}');
		await vi.waitFor(() => expect(document.activeElement).toBe(item('open')));
		await userEvent.keyboard('{ArrowDown}');
		await userEvent.keyboard('{Enter}');
		expect(onSelect).toHaveBeenCalledWith('export');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

		await userEvent.keyboard('{ArrowDown}');
		await vi.waitFor(() => expect(document.activeElement).toBe(item('open')));
		await userEvent.keyboard(' ');
		expect(onSelect).toHaveBeenLastCalledWith('open');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
	});

	it('selects on click, ignores disabled items, and highlights on hover', async () => {
		const onSelect = vi.fn();
		const { trigger, content, item } = mountMenu(onSelect);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));

		await userEvent.hover(item('export'));
		await vi.waitFor(() => expect(item('export').hasAttribute('data-highlighted')).toBe(true));

		await userEvent.click(item('save'), { force: true });
		expect(onSelect).not.toHaveBeenCalled();
		expect(isOpen(content)).toBe(true);

		await userEvent.click(item('close'));
		expect(onSelect).toHaveBeenCalledWith('close');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
	});

	it('dismisses on an outside click and on Tab', async () => {
		const { container, trigger, content, item } = mountMenu(vi.fn());
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		await userEvent.click(container.querySelector('.outside')!);
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));

		trigger.focus();
		await userEvent.keyboard('{ArrowDown}');
		await vi.waitFor(() => expect(document.activeElement).toBe(item('open')));
		await userEvent.tab();
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		expect(document.activeElement).toBe(container.querySelector('.after'));
	});
});
