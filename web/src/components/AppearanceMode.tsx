'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';

export type AppearanceMode = 'system' | 'light' | 'dark';
type AppearanceModeContextValue = { mode: AppearanceMode; setMode: (mode: AppearanceMode) => void };

const STORAGE_KEY = 'platform:appearance-mode';
const labels: Record<AppearanceMode, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

const AppearanceContext = createContext<AppearanceModeContextValue | null>(null);

export function useAppearanceMode(): AppearanceModeContextValue {
  const value = useContext(AppearanceContext);
  if (!value) throw new Error('useAppearanceMode must be used within AppearanceModeProvider');
  return value;
}

export function AppearanceModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<AppearanceMode>('system');
  const [storageReady, setStorageReady] = useState(false);

  useEffect(() => {
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(STORAGE_KEY); } catch { /* Storage denial keeps the system preference. */ }
    if (stored === 'system' || stored === 'light' || stored === 'dark') setMode(stored);
    setStorageReady(true);
  }, []);

  useEffect(() => {
    const syncStoredMode = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      if (event.newValue === 'system' || event.newValue === 'light' || event.newValue === 'dark') {
        setMode(event.newValue);
      } else if (event.newValue === null) {
        setMode('system');
      }
    };
    window.addEventListener('storage', syncStoredMode);
    return () => window.removeEventListener('storage', syncStoredMode);
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = mode === 'dark' || (mode === 'system' && media.matches) ? 'dark' : 'light';
      document.documentElement.dataset.appearanceMode = resolved;
      document.documentElement.dataset.appearancePreference = mode;
    };
    apply();
    try { window.localStorage.setItem(STORAGE_KEY, mode); } catch { /* Appearance still applies when storage is unavailable. */ }
    if (mode === 'system') {
      media.addEventListener?.('change', apply);
      return () => media.removeEventListener?.('change', apply);
    }
  }, [mode, storageReady]);

  return (
    <AppearanceContext.Provider value={{ mode, setMode }}>
      {children}
      <AppearanceModeControl mode={mode} onChange={setMode} />
    </AppearanceContext.Provider>
  );
}

function AppearanceModeControl({ mode, onChange }: { mode: AppearanceMode; onChange: (mode: AppearanceMode) => void }) {
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  return (
    <details className="fixed bottom-4 end-4 z-[60] text-[var(--text-primary)]">
      <summary aria-label="Choose appearance mode" className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold shadow-sm hover:border-[var(--border-strong)]">
        <Icon size={15} aria-hidden="true" />
        <span className="hidden sm:inline">{labels[mode]}</span>
        <span className="sr-only"> appearance</span>
      </summary>
      <div className="absolute bottom-12 end-0 w-36 rounded-[var(--site-card-radius,0.75rem)] border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-lg">
        {(Object.keys(labels) as AppearanceMode[]).map((option) => (
          <label key={option} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--site-control-radius,0.5rem)] px-2 text-xs hover:bg-[var(--surface-2)]">
            <input type="radio" name="appearance-mode" checked={mode === option} onChange={() => onChange(option)} />
            {labels[option]}
          </label>
        ))}
      </div>
    </details>
  );
}
