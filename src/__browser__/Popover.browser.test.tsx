import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { userEvent } from 'vite-plus/test/browser';
import { render } from '@solidjs/web';
import { createSignal } from 'solid-js';
import type { JSX } from '@solidjs/web';
import '../global.css';
import { Popover, type PopoverPlacement } from '../ui/components/popover';

const disposers: Array<() => void> = [];

afterEach(() => {
	for (const dispose of disposers) dispose();
	disposers.length = 0;
	document.body.innerHTML = '';
});

function mount(ui: () => JSX.Element): HTMLElement {
	const container = document.createElement('div');
	container.style.padding = '120px';
	document.body.appendChild(container);
	disposers.push(render(ui, container));
	return container;
}

function parts(container: HTMLElement) {
	const trigger = container.querySelector<HTMLButtonElement>('[data-popover-trigger]')!;
	const content = container.querySelector<HTMLElement>('.ui-popover')!;
	return { trigger, content };
}

const isOpen = (content: HTMLElement): boolean => content.matches(':popover-open');

function BasicPopover(props: {
	placement?: PopoverPlacement;
	modal?: boolean;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	return (
		<div>
			<p class="outside-text">Outside text</p>
			<button type="button" class="outside-button">
				Outside button
			</button>
			<Popover.Root
				open={props.open}
				onOpenChange={props.onOpenChange}
				placement={props.placement}
				gutter={10}
				modal={props.modal}
			>
				<Popover.Trigger class="trigger">Open</Popover.Trigger>
				<Popover.Content class="panel" aria-label="Test popover">
					<button type="button" class="first">
						First
					</button>
					<button type="button" class="second">
						Second
					</button>
					<Popover.CloseTrigger class="close">Close</Popover.CloseTrigger>
				</Popover.Content>
			</Popover.Root>
		</div>
	);
}

describe('Popover primitive', () => {
	it('opens from the trigger, wires ARIA, and focuses the first tabbable element', async () => {
		const container = mount(() => <BasicPopover />);
		const { trigger, content } = parts(container);
		expect(isOpen(content)).toBe(false);
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
		expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
		expect(trigger.getAttribute('aria-controls')).toBe(content.id);
		expect(content.getAttribute('role')).toBe('dialog');

		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		expect(trigger.dataset.state).toBe('open');
		expect(content.dataset.state).toBe('open');
		await vi.waitFor(() => expect(document.activeElement).toBe(content.querySelector('.first')));
	});

	it('closes on Escape and restores focus to the trigger', async () => {
		const container = mount(() => <BasicPopover />);
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(document.activeElement).toBe(content.querySelector('.first')));

		await userEvent.keyboard('{Escape}');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
	});

	it('dismisses on an outside click; focus returns to the trigger only when nothing took it', async () => {
		const container = mount(() => <BasicPopover />);
		const { trigger, content } = parts(container);

		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		await userEvent.click(container.querySelector('.outside-text')!);
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		const outsideButton = container.querySelector<HTMLButtonElement>('.outside-button')!;
		await userEvent.click(outsideButton);
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		expect(document.activeElement).toBe(outsideButton);
	});

	it('toggles closed when the trigger is clicked again', async () => {
		const container = mount(() => <BasicPopover />);
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		expect(trigger.dataset.state).toBe('closed');
	});

	it('closes from CloseTrigger and restores focus', async () => {
		const container = mount(() => <BasicPopover />);
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		await userEvent.click(content.querySelector<HTMLButtonElement>('.close')!);
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
	});

	it('follows controlled state and reports changes through onOpenChange', async () => {
		const [open, setOpen] = createSignal(false);
		const onOpenChange = vi.fn((next: boolean) => setOpen(next));
		const container = mount(() => <BasicPopover open={open()} onOpenChange={onOpenChange} />);
		const { trigger, content } = parts(container);

		setOpen(true);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		expect(onOpenChange).not.toHaveBeenCalled();

		await userEvent.keyboard('{Escape}');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		expect(onOpenChange).toHaveBeenLastCalledWith(false);
		expect(trigger.getAttribute('aria-expanded')).toBe('false');

		await userEvent.click(trigger);
		await vi.waitFor(() => expect(onOpenChange).toHaveBeenLastCalledWith(true));
		expect(trigger.getAttribute('aria-expanded')).toBe('true');

		setOpen(false);
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
	});

	it('stays open when a controlled parent refuses to close', async () => {
		const onOpenChange = vi.fn();
		const container = mount(() => <BasicPopover open onOpenChange={onOpenChange} />);
		const { content } = parts(container);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));

		await userEvent.click(container.querySelector('.outside-text')!);
		await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));

		await userEvent.click(content.querySelector<HTMLButtonElement>('.close')!);
		await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(2));
		expect(isOpen(content)).toBe(true);
	});

	it('places bottom-end content below the trigger, right-aligned, after the gutter', async () => {
		const container = mount(() => <BasicPopover placement="bottom-end" />);
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		const t = trigger.getBoundingClientRect();
		const c = content.getBoundingClientRect();
		expect(Math.abs(c.top - (t.bottom + 10))).toBeLessThanOrEqual(1);
		expect(Math.abs(c.right - t.right)).toBeLessThanOrEqual(1);
	});

	it('places right-start content beside the trigger, top-aligned', async () => {
		const container = mount(() => <BasicPopover placement="right-start" />);
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		const t = trigger.getBoundingClientRect();
		const c = content.getBoundingClientRect();
		expect(Math.abs(c.left - (t.right + 10))).toBeLessThanOrEqual(1);
		expect(Math.abs(c.top - t.top)).toBeLessThanOrEqual(1);
	});

	it('keeps content too tall for either side below the trigger', async () => {
		const container = mount(() => (
			<Popover.Root placement="bottom-start" gutter={10}>
				<Popover.Trigger>Open</Popover.Trigger>
				<Popover.Content>
					<div style={{ height: `${innerHeight * 2}px` }}>Tall</div>
				</Popover.Content>
			</Popover.Root>
		));
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		const t = trigger.getBoundingClientRect();
		const c = content.getBoundingClientRect();
		expect(Math.abs(c.top - (t.bottom + 10))).toBeLessThanOrEqual(1);
	});

	it('flips above the trigger when only the space above fits', async () => {
		const container = mount(() => (
			<div style={{ 'padding-top': `${innerHeight - 160}px` }}>
				<Popover.Root placement="bottom-start" gutter={10}>
					<Popover.Trigger>Open</Popover.Trigger>
					<Popover.Content>
						<div style={{ height: '200px' }}>Flip</div>
					</Popover.Content>
				</Popover.Root>
			</div>
		));
		const { trigger, content } = parts(container);
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(isOpen(content)).toBe(true));
		const t = trigger.getBoundingClientRect();
		const c = content.getBoundingClientRect();
		expect(Math.abs(c.bottom - (t.top - 10))).toBeLessThanOrEqual(1);
	});

	it('modal popovers ignore outside clicks, trap Tab, and close on Escape', async () => {
		const container = mount(() => <BasicPopover modal />);
		const { trigger, content } = parts(container);
		expect(content.getAttribute('popover')).toBe('manual');
		await userEvent.click(trigger);
		await vi.waitFor(() => expect(document.activeElement).toBe(content.querySelector('.first')));
		expect(content.getAttribute('aria-modal')).toBe('true');

		await userEvent.click(container.querySelector('.outside-text')!);
		expect(isOpen(content)).toBe(true);

		content.querySelector<HTMLButtonElement>('.close')!.focus();
		await userEvent.tab();
		expect(document.activeElement).toBe(content.querySelector('.first'));
		await userEvent.tab({ shift: true });
		expect(document.activeElement).toBe(content.querySelector('.close'));

		await userEvent.keyboard('{Escape}');
		await vi.waitFor(() => expect(isOpen(content)).toBe(false));
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
	});

	it('does not open from a disabled trigger', async () => {
		const container = mount(() => (
			<Popover.Root>
				<Popover.Trigger disabled>Open</Popover.Trigger>
				<Popover.Content>
					<p>Body</p>
				</Popover.Content>
			</Popover.Root>
		));
		const { trigger, content } = parts(container);
		await userEvent.click(trigger, { force: true });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(isOpen(content)).toBe(false);
	});
});
