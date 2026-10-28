'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { createContext, useContext, useEffect, useState } from 'react';
import { Theme } from '@radix-ui/themes';
import { useApiInfo } from '@platform/api-client';
import { useCustomiserPreview } from '@/lib/useCustomiserPreview';
import type { MessageTranslator } from '@/lib/messageTranslator';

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
  const info = useApiInfo();
  const preview = useCustomiserPreview(info.data?.site_id);
  const [mode, setMode] = useState<AppearanceMode>('system');
  const [storageReady, setStorageReady] = useState(false);
  const effectiveMode = preview?.appearance_mode ?? mode;
  const previewActive = Boolean(preview);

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
      const resolved = effectiveMode === 'dark' || (effectiveMode === 'system' && media.matches) ? 'dark' : 'light';
      document.documentElement.dataset.appearanceMode = resolved;
      document.documentElement.dataset.appearancePreference = effectiveMode;
      document.documentElement.classList.toggle('dark', resolved === 'dark');
      document.documentElement.classList.toggle('light', resolved === 'light');
    };
    apply();
    if (!previewActive) {
      try { window.localStorage.setItem(STORAGE_KEY, mode); } catch { /* Appearance still applies when storage is unavailable. */ }
    }
    if (effectiveMode === 'system') {
      media.addEventListener?.('change', apply);
      return () => media.removeEventListener?.('change', apply);
    }
  }, [effectiveMode, mode, previewActive, storageReady]);

  return (
    <AppearanceContext.Provider value={{ mode: effectiveMode, setMode }}>
      <Theme
        appearance={effectiveMode === 'system' ? 'inherit' : effectiveMode}
        accentColor="teal"
        grayColor="slate"
        radius="medium"
        scaling="90%"
        hasBackground={false}
      >
        {children}
      </Theme>
    </AppearanceContext.Provider>
  );
}

export function AppearanceModeControl({ mode, onChange, translate }: { mode: AppearanceMode; onChange: (mode: AppearanceMode) => void; translate: MessageTranslator }) {
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  const nextMode = mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system';
  return (
    <button type="button" aria-label={translate('Appearance: {mode}. Switch to {next}', { mode: translate(labels[mode]), next: translate(labels[nextMode]) })} title={translate('Appearance: {mode}', { mode: translate(labels[mode]) })} onClick={() => onChange(nextMode)} className="grid h-11 w-11 place-items-center text-[var(--admin-theme-text-inverse,var(--text-primary))] hover:bg-[var(--admin-theme-navigation-hover,var(--surface-2))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--admin-theme-focus-ring,var(--focus))]">
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}
