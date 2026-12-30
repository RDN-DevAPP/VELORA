import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';

function getInitialGovTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem('velora_gov_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    // ignore
  }
  return 'light';
}

export const GovThemeToggle: React.FC<{ variant?: 'sidebar' | 'floating' }> = ({
  variant = 'sidebar',
}) => {
  const [theme, setTheme] = useState<Theme>(getInitialGovTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('velora_gov_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const isDark = theme === 'dark';

  if (variant === 'floating') {
    return (
      <button
        type="button"
        onClick={() => setTheme(isDark ? 'light' : 'dark')}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold text-white transition-colors"
        title={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
      >
        {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-velora-teal" />}
        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      className="w-full py-2 px-3 rounded-[8px] bg-white/10 hover:bg-white/20 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
      title={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
    >
      {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-velora-teal" />}
      <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
    </button>
  );
};
