import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

export interface ThemeToggleProps {
  /** 'surface' untuk header terang/gelap biasa; 'navy' untuk header Midnight Navy */
  variant?: 'surface' | 'navy';
  showLabel?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'surface',
  showLabel = false,
  className = '',
}) => {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const isDark = theme === 'dark';

  const variantClass =
    variant === 'navy'
      ? 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
      : 'bg-velora-cloud hover:bg-velora-border/60 text-velora-navy dark:text-slate-100 border border-velora-border';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`inline-flex items-center justify-center gap-1.5 h-9 ${
        showLabel ? 'px-3' : 'w-9'
      } rounded-[10px] text-xs font-semibold transition-all duration-150 ${variantClass} ${className}`}
      title={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
      aria-label={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400 shrink-0" />
      ) : (
        <Moon className="h-4 w-4 text-velora-blue shrink-0" />
      )}
      {showLabel && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
    </button>
  );
};
