'use client';

import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useState } from 'react';

export function AdminScreenMeta({
  help,
  options,
}: {
  help: React.ReactNode;
  options?: React.ReactNode;
}) {
  const [panel, setPanel] = useState<'help' | 'options' | null>(null);
  const panelId = useId();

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
      className={panel
        ? 'relative -mx-4 -mt-4 mb-3 pb-11 sm:-mx-5 sm:-mt-5 sm:pb-7'
        : 'relative -mt-4 mb-1 sm:mt-0 sm:h-0'}
    >
      <div
        className={`right-0 z-20 flex justify-end ${panel ? 'absolute bottom-0' : 'relative sm:absolute sm:top-0 sm:-top-5'}`}
      >
        {options && (
          <ScreenMetaButton
            controls={panelId}
            expanded={panel === 'options'}
            onClick={() => setPanel((current) => (current === 'options' ? null : 'options'))}
          >
            Screen Options
          </ScreenMetaButton>
        )}
        <ScreenMetaButton
          controls={panelId}
          expanded={panel === 'help'}
          onClick={() => setPanel((current) => (current === 'help' ? null : 'help'))}
        >
          Help
        </ScreenMetaButton>
      </div>
      {panel && (
        <section
          className="relative z-10 border-b border-[var(--border-strong)] bg-white px-4 py-4 text-sm leading-5 text-[var(--text-secondary)] shadow-sm sm:px-5"
          id={panelId}
          aria-label={panel === 'help' ? 'Help' : 'Screen options'}
        >
          <div className="max-w-4xl">{panel === 'help' ? help : options}</div>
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
      className="-ml-px flex min-h-11 items-center gap-1 border border-t-0 border-[var(--border-strong)] bg-white px-3 text-[13px] text-[var(--text-secondary)] hover:bg-slate-50 hover:text-[var(--teal-700)] focus-visible:relative focus-visible:z-10 sm:h-7 sm:min-h-7 sm:px-2.5 sm:text-xs"
      onClick={onClick}
    >
      {children}
      <ChevronDown size={13} className={expanded ? 'rotate-180' : ''} />
    </button>
  );
}
