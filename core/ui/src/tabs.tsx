'use client';

import * as React from 'react';
import { cn } from './utils';

type TabsContextValue = {
  baseId: string;
  value: string;
  onValueChange: (value: string) => void;
};

const TabsContext = React.createContext<TabsContextValue | null>(null);

export function Tabs({
  children,
  className,
  value,
  onValueChange,
}: {
  children: React.ReactNode;
  className?: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const baseId = `tabs-${React.useId().replaceAll(':', '')}`;
  const context = React.useMemo(
    () => ({ baseId, value, onValueChange }),
    [baseId, onValueChange, value],
  );
  return <TabsContext.Provider value={context}><div className={cn('min-w-0 max-w-full', className)}>{children}</div></TabsContext.Provider>;
}

export const TabsList = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, onKeyDown, ...properties }, reference) => (
  <div
    {...properties}
    ref={reference}
    className={cn(
      'flex min-w-0 max-w-full gap-px overflow-x-auto overflow-y-hidden border-b border-[var(--border,#dcdcde)] bg-[var(--surface-2,#f6f7f7)]',
      className,
    )}
    role="tablist"
    onKeyDown={(event) => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (direction === 0 && event.key !== 'Home' && event.key !== 'End') return;
      const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')];
      const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (tabs.length === 0 || currentIndex < 0) return;
      event.preventDefault();
      const nextIndex = event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (currentIndex + direction + tabs.length) % tabs.length;
      tabs[nextIndex]?.focus();
      tabs[nextIndex]?.click();
    }}
  />
));
TabsList.displayName = 'TabsList';

export const TabsTrigger = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'value'> & { value: string }
>(({ children, className, disabled, onClick, value, ...properties }, reference) => {
  const tabs = useTabs();
  const active = tabs.value === value;
  return (
    <button
      {...properties}
      ref={reference}
      aria-controls={tabPanelId(tabs.baseId, value)}
      aria-selected={active}
      className={cn(
        'min-h-11 shrink-0 border border-b-0 px-4 text-sm font-medium transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus,#2271b1)] sm:min-h-9',
        active
          ? 'border-[var(--border-strong,#c3c4c7)] bg-[var(--surface,#fff)] text-[var(--accent,#2271b1)]'
          : 'border-transparent text-[var(--text-secondary,#646970)] hover:bg-[var(--surface,#fff)] hover:text-[var(--accent,#2271b1)]',
        className,
      )}
      disabled={disabled}
      id={tabTriggerId(tabs.baseId, value)}
      role="tab"
      tabIndex={active ? 0 : -1}
      type="button"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) tabs.onValueChange(value);
      }}
    >
      {children}
    </button>
  );
});
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { value: string; forceMount?: boolean }
>(({ className, forceMount = false, value, ...properties }, reference) => {
  const tabs = useTabs();
  const active = tabs.value === value;
  if (!active && !forceMount) return null;
  return (
    <div
      {...properties}
      ref={reference}
      aria-labelledby={tabTriggerId(tabs.baseId, value)}
      className={cn('min-w-0 max-w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus,#2271b1)]', className)}
      hidden={!active}
      id={tabPanelId(tabs.baseId, value)}
      role="tabpanel"
      tabIndex={0}
    />
  );
});
TabsContent.displayName = 'TabsContent';

function useTabs(): TabsContextValue {
  const context = React.useContext(TabsContext);
  if (!context) throw new Error('Tabs components must be rendered inside Tabs.');
  return context;
}

function tabTriggerId(baseId: string, value: string): string {
  return `${baseId}-tab-${safeId(value)}`;
}

function tabPanelId(baseId: string, value: string): string {
  return `${baseId}-panel-${safeId(value)}`;
}

function safeId(value: string): string {
  return value.replaceAll(/[^a-zA-Z0-9_-]/gu, '-');
}
