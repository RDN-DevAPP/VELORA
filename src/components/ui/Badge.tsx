import React from 'react';

export type BadgeVariant = 'navy' | 'teal' | 'blue' | 'neutral' | 'amber' | 'danger';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
}

const variantClasses: Record<BadgeVariant, string> = {
  navy: 'bg-velora-navy text-white',
  teal: 'bg-velora-teal-soft text-[#0B806B] ring-1 ring-velora-teal/25',
  blue: 'bg-velora-blue-soft text-velora-blue ring-1 ring-velora-blue/20',
  neutral: 'bg-slate-100 text-velora-slate ring-1 ring-slate-200',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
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
      className={`inline-flex items-center gap-1.5 font-semibold rounded-full whitespace-nowrap ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
};
