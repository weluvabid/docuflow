import type { ComponentProps } from 'react';

type ButtonVariant = 'primary' | 'secondary';

interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant;
}

const BASE_CLASSES =
  'inline-flex items-center justify-center rounded-md border px-3 text-xs font-medium transition-colors';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'min-h-9.5 border-stone-800 bg-stone-800 px-4 text-white hover:border-stone-700 hover:bg-stone-700 disabled:cursor-wait disabled:opacity-60',
  secondary:
    'min-h-8.5 border-stone-300 bg-white text-stone-800 hover:border-stone-400 hover:bg-stone-50',
};

export function Button({ variant = 'secondary', className = '', ...props }: ButtonProps) {
  return (
    <button className={`${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${className}`} {...props} />
  );
}
