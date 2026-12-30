import React from 'react';

interface VeloraLogoProps {
  variant?: 'light' | 'dark';
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const VeloraLogo: React.FC<VeloraLogoProps> = ({
  variant = 'dark',
  showTagline = false,
  size = 'md',
}) => {
  const iconSizes = {
    sm: 'h-8 w-8 rounded-lg p-1',
    md: 'h-10 w-10 rounded-[10px] p-1',
    lg: 'h-12 w-12 rounded-xl p-1.5',
  };

  const wordmarkSizes = {
    sm: 'text-lg',
    md: 'text-xl',
    lg: 'text-2xl',
  };

  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div
        className={`${iconSizes[size]} flex items-center justify-center shrink-0 bg-white keep-light shadow-velora-sm ring-1 ${
          variant === 'light' ? 'ring-white/25' : 'ring-velora-border'
        }`}
      >
        <img
          src="/velora-mark.png"
          alt="Logo VELORA"
          className="h-full w-full object-contain"
        />
      </div>
      <div className="leading-tight">
        <span
          className={`font-display font-extrabold tracking-tight ${wordmarkSizes[size]} ${
            variant === 'light' ? 'text-white' : 'text-velora-navy'
          }`}
        >
          VELOR
          <span className="relative inline-block">
            A
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-velora-teal ml-0.5 align-baseline" />
          </span>
        </span>
        {showTagline && (
          <p
            className={`text-xs font-medium mt-0.5 ${
              variant === 'light' ? 'text-white/65' : 'text-velora-muted'
            }`}
          >
            Smart Transactions, Smarter Regions.
          </p>
        )}
      </div>
    </div>
  );
};
