import React from 'react';

export type BadgeVariant = 'navy' | 'teal' | 'blue' | 'neutral' | 'amber' | 'danger';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
}

const variantClasses: Record<BadgeVariant, string> = {
  navy: 'bg-velora-navy text-white dark:bg-velora-blue',
  teal: 'bg-velora-teal-soft text-[#0B806B] dark:text-teal-300 ring-1 ring-velora-teal/30',
  blue: 'bg-velora-blue-soft text-velora-blue dark:text-blue-300 ring-1 ring-velora-blue/25',
  neutral: 'bg-slate-100 text-velora-slate dark:bg-slate-800 dark:text-slate-200 ring-1 ring-slate-200 dark:ring-slate-600',
  amber: 'bg-amber-50 text-amber-700 dark:text-amber-300 ring-1 ring-amber-200 dark:ring-amber-400/35',
  danger: 'bg-rose-50 text-rose-700 dark:text-rose-300 ring-1 ring-rose-200 dark:ring-rose-400/35',
};

const sizeClasses = {
  sm: 'px-2 py-0.5 text-[11px]',
  md: 'px-2.5 py-1 text-xs',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  size = 'md',
  className = '',
  children,
  ...props
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-full max-w-full break-words leading-snug ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
};
