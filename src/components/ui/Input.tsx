import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leftAdornment?: React.ReactNode;
  rightAdornment?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      hint,
      error,
      leftAdornment,
      rightAdornment,
      id,
      className = '',
      ...props
    },
    ref
  ) => {
    const inputId = id || React.useId();

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-velora-navy mb-1.5"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftAdornment && (
            <span className="absolute left-3 text-velora-muted pointer-events-none flex items-center">
              {leftAdornment}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={`w-full h-11 rounded-[10px] bg-white border text-sm text-velora-navy placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
              error
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                : 'border-velora-border hover:border-slate-300 focus:border-velora-blue focus:ring-velora-blue/20'
            } ${leftAdornment ? 'pl-10' : 'px-3.5'} ${
              rightAdornment ? 'pr-10' : 'px-3.5'
            } ${className}`}
            {...props}
          />
          {rightAdornment && (
            <span className="absolute right-3 text-velora-muted flex items-center">
              {rightAdornment}
            </span>
          )}
        </div>
        {error ? (
          <p className="mt-1 text-xs font-medium text-rose-600">{error}</p>
        ) : hint ? (
          <p className="mt-1 text-xs text-velora-muted">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
