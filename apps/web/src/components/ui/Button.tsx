import type { ComponentProps } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border-transparent bg-accent font-bold text-on-accent',
  secondary: 'border-accent-text bg-transparent font-semibold text-accent-text',
  danger: 'border-alert bg-transparent font-semibold text-alert',
};

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
}

/**
 * Style Guide §6.1. Use one primary button per view; confirm danger actions.
 * When disabled, show the reason nearby.
 */
export function Button({
  variant = 'primary',
  type = 'button',
  className = '',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`focus-ring inline-flex h-11 items-center justify-center gap-2 rounded border px-5 font-display text-sm tracking-[0.1em] uppercase disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
