import React, { useEffect, useState } from 'react';
import { storedTheme, saveTheme, resolveTheme, applyTheme, type ThemePreference } from '@/lib/theme';


const NEXT: Record<ThemePreference, ThemePreference> = {
  system: "light",
  light: "dark",
  dark: "system",
};

const LABEL: Record<ThemePreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};
function SunIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  );
}

function SystemIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}
export function ThemeToggle() {
  const [preference, setPreference] = useState<ThemePreference>(() => storedTheme(typeof window !== 'undefined' ? localStorage : null));

  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = resolveTheme(preference, prefersDark);
    applyTheme(preference);
    saveTheme(typeof window !== 'undefined' ? localStorage : null, preference);
  }, [preference]);

  const nextPref = NEXT[preference];

  return (
    <button
      onClick={() => setPreference(nextPref)}
      aria-label={`Theme: ${LABEL[preference]}`}
      className="p-2 rounded-lg text-fg hover:bg-fg/10 transition-colors flex items-center gap-1.5 text-xs font-medium"
      title={`Theme: ${LABEL[preference]}`}
    >
      {preference === 'light' ? <SunIcon /> : preference === 'dark' ? <MoonIcon /> : <SystemIcon />}
      <span className="hidden sm:inline">{LABEL[preference]}</span>
    </button>
  );
}
