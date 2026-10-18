'use client';

import { ChevronDown, CircleHelp } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, cn } from '@platform/ui';
import { useAdminTranslations } from './adminLocalization';

export function AdminHelpAction({ help }: { help: React.ReactNode }) {
  const __ = useAdminTranslations();
  const [open, setOpen] = useState(false);
  const id = useId();
  return <Dialog open={open} onOpenChange={setOpen}>
    <Button type="button" variant="outline" className="min-h-11 min-w-11 gap-2" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(true)}><CircleHelp size={16} aria-hidden="true" />{__('Help')}</Button>
    <DialogContent id={id}>
      <DialogHeader><DialogTitle>{__('Help')}</DialogTitle><DialogDescription>{typeof help === 'string' ? __(help) : help}</DialogDescription></DialogHeader>
    </DialogContent>
  </Dialog>;
}

export function AdminScreenMeta({
  help,
  options,
}: {
  help: React.ReactNode;
  options?: React.ReactNode;
}) {
  const __ = useAdminTranslations();
  const [panel, setPanel] = useState<'help' | 'options' | null>(null);
  const panelId = useId();
  const localizedHelp = typeof help === 'string' ? __(help) : help;
  const localizedOptions = typeof options === 'string' ? __(options) : options;

  useEffect(() => {
    if (!panel) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanel(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [panel]);
  return (
    <div
      className={cn(
        'relative z-30',
        panel
          ? '-mx-4 -mt-4 mb-11 sm:-mx-5 sm:-mt-5 sm:mb-10'
          : 'h-7 sm:h-0',
      )}
    >
      <div
        className={cn(
          'absolute right-0 z-20 flex justify-end',
          panel ? '-bottom-8' : '-top-4 sm:-top-5',
        )}
      >
        {options && (
          <ScreenMetaButton
            controls={panelId}
            expanded={panel === 'options'}
            onClick={() => setPanel((current) => (current === 'options' ? null : 'options'))}
          >
            {__('Screen Options')}
          </ScreenMetaButton>
        )}
        <ScreenMetaButton
          controls={panelId}
          expanded={panel === 'help'}
          onClick={() => setPanel((current) => (current === 'help' ? null : 'help'))}
        >
          {__('Help')}
        </ScreenMetaButton>
      </div>
      {panel && (
        <section
          className="border-b border-[var(--border-strong)] bg-[var(--surface)] px-4 py-4 text-[13px] leading-5 text-[var(--text-secondary)] sm:px-5"
          id={panelId}
          aria-label={__(panel === 'help' ? 'Help' : 'Screen options')}
        >
          {panel === 'help' ? (
            <div className="admin-help-panel">
              <div className="admin-help-tabs" role="tablist" aria-label={__('Help topics')}>
                <button type="button" role="tab" aria-selected="true">{__('Overview')}</button>
              </div>
              <div className="admin-help-topic" role="tabpanel">{localizedHelp}</div>
            </div>
          ) : localizedOptions}
        </section>
      )}
    </div>
  );
}

function ScreenMetaButton({
  children,
  controls,
  expanded,
  onClick,
}: {
  children: React.ReactNode;
  controls: string;
  expanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-controls={controls}
      aria-expanded={expanded}
      className="-ml-px flex min-h-11 items-center gap-1 border border-t-0 border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--link)] focus-visible:relative focus-visible:z-10 sm:h-8 sm:min-h-8 sm:px-3 sm:text-xs"
      onClick={onClick}
    >
      {children}
      <ChevronDown size={13} className={expanded ? 'rotate-180' : ''} />
    </button>
  );
}
