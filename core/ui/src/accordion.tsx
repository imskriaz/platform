'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './utils';

export const Accordion = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...properties }, reference) => (
  <div ref={reference} className={cn('divide-y divide-[var(--border-strong,#c3c4c7)]', className)} {...properties} />
));
Accordion.displayName = 'Accordion';

export const AccordionItem = React.forwardRef<
  HTMLDetailsElement,
  React.DetailsHTMLAttributes<HTMLDetailsElement>
>(({ className, ...properties }, reference) => (
  <details ref={reference} className={cn('group bg-[var(--surface,#fff)]', className)} {...properties} />
));
AccordionItem.displayName = 'AccordionItem';

export const AccordionTrigger = React.forwardRef<
  HTMLElement,
  React.HTMLAttributes<HTMLElement>
>(({ children, className, ...properties }, reference) => (
  <summary
    ref={reference}
    className={cn(
      'flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 text-sm font-semibold text-[var(--text-primary,#1d2327)] hover:bg-[var(--surface-2,#f6f7f7)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus,#2271b1)] [&::-webkit-details-marker]:hidden',
      className,
    )}
    {...properties}
  >
    <span>{children}</span>
    <ChevronDown aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" size={17} />
  </summary>
));
AccordionTrigger.displayName = 'AccordionTrigger';

export const AccordionContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...properties }, reference) => (
  <div ref={reference} className={cn('border-t border-[var(--border,#dcdcde)] p-4', className)} {...properties} />
));
AccordionContent.displayName = 'AccordionContent';
