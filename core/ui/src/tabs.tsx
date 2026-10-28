'use client';

import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from './utils';

const TabsValueContext = React.createContext('');

export function Tabs({ className, value, onValueChange, ...props }: Omit<React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root>, 'value' | 'onValueChange' | 'defaultValue'> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  return <TabsValueContext.Provider value={value}><TabsPrimitive.Root className={cn('min-w-0 max-w-full', className)} value={value} onValueChange={onValueChange} {...props} /></TabsValueContext.Provider>;
}

export const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List ref={ref} className={cn('flex min-w-0 max-w-full gap-px overflow-x-auto overflow-y-hidden border-b border-[var(--border)] bg-[var(--surface-2)]', className)} {...props} />
));
TabsList.displayName = TabsPrimitive.List.displayName;

export const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger ref={ref} className={cn(
    'min-h-11 min-w-11 shrink-0 rounded-t-[var(--site-control-radius)] border-b-2 border-transparent px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--link)] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] disabled:pointer-events-none disabled:opacity-50 data-[state=active]:border-[var(--link)] data-[state=active]:bg-[var(--surface)] data-[state=active]:font-semibold data-[state=active]:text-[var(--link)]',
    className,
  )} {...props} />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

export const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  Omit<React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>, 'forceMount'> & { forceMount?: boolean }
>(({ className, forceMount, value, 'aria-label': label, 'aria-labelledby': labelledBy, ...props }, ref) => {
  const active = React.useContext(TabsValueContext) === value;
  // Preserve hidden mounted forms and explicitly named panels without absent triggers.
  return <TabsPrimitive.Content {...props} ref={ref} value={value} forceMount={forceMount ? true : undefined} hidden={!active} aria-label={label} {...(label || labelledBy !== undefined ? { 'aria-labelledby': labelledBy } : {})} className={cn('min-w-0 max-w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]', className)} />;
});
TabsContent.displayName = TabsPrimitive.Content.displayName;
