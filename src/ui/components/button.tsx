import { omit } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { cn } from '../../lib/utils';

export type ButtonVariant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
export type ButtonSize = 'default' | 'sm' | 'lg' | 'icon';

interface ButtonVariantOptions {
	variant?: ButtonVariant | null;
	size?: ButtonSize | null;
}

export function buttonVariants(options: ButtonVariantOptions = {}): string {
	return cn(
		'button',
		`button-variant-${options.variant ?? 'secondary'}`,
		`button-size-${options.size ?? 'default'}`
	);
}

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> &
	ButtonVariantOptions & {
		class?: string;
	};

export function Button(props: ButtonProps): JSX.Element {
	const rest = omit(props, 'class', 'variant', 'size', 'type');

	return (
		<button
			{...rest}
			type={props.type ?? 'button'}
			class={cn(buttonVariants({ variant: props.variant, size: props.size }), props.class)}
		/>
	);
}
