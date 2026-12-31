import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-velora-teal text-white hover:bg-velora-teal-hover active:bg-[#0C8C75] shadow-velora-sm focus-visible:ring-velora-teal/40',
  secondary:
    'bg-velora-navy text-white hover:bg-velora-navy-light active:bg-velora-navy-dark dark:bg-velora-blue dark:hover:bg-blue-500 shadow-velora-sm focus-visible:ring-velora-navy/40',
  outline:
    'bg-white text-velora-navy border border-velora-border hover:bg-velora-cloud hover:border-slate-300 dark:bg-slate-800/80 dark:text-slate-100 dark:border-slate-600 dark:hover:bg-slate-700/80 focus-visible:ring-velora-blue/30',
  ghost:
    'bg-transparent text-velora-slate hover:bg-velora-navy/5 hover:text-velora-navy dark:text-slate-200 dark:hover:bg-white/10 dark:hover:text-white focus-visible:ring-velora-blue/30',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800 shadow-velora-sm focus-visible:ring-rose-500/40',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-xs gap-1.5 rounded-xl',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-sm gap-2.5 rounded-xl',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      disabled,
      className = '',
      children,
      type = 'button',
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={`inline-flex items-center justify-center text-center leading-tight font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:opacity-55 disabled:pointer-events-none ${variantClasses[variant]} ${sizeClasses[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        <span>{children}</span>
        {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';
