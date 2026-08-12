'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

export function AdminScreenMeta({
  help,
  options,
}: {
  help: React.ReactNode;
  options?: React.ReactNode;
}) {
  const [panel, setPanel] = useState<'help' | 'options' | null>(null);
  return (
    <div
      className={panel
        ? '-mx-4 -mt-4 mb-2 sm:-mx-5 sm:-mt-5'
        : '-mx-4 -mt-4 h-11 sm:-mx-5 sm:-mt-5 sm:h-8'}
    >
      <div className="absolute right-0 top-0 z-10 flex justify-end">
        {options && (
          <ScreenMetaButton
            expanded={panel === 'options'}
            onClick={() => setPanel((current) => (current === 'options' ? null : 'options'))}
          >
            Screen Options
          </ScreenMetaButton>
        )}
        <ScreenMetaButton
          expanded={panel === 'help'}
          onClick={() => setPanel((current) => (current === 'help' ? null : 'help'))}
        >
          Help
        </ScreenMetaButton>
      </div>
      {panel && (
        <section
          className="relative z-[5] border-b border-[var(--border-strong)] bg-white px-4 pb-3 pt-14 text-sm text-[var(--text-secondary)] shadow-sm sm:px-5 sm:pb-3 sm:pt-12"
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
  expanded,
  onClick,
}: {
  children: React.ReactNode;
  expanded: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      className="flex min-h-11 items-center gap-1 border-x border-b border-[var(--border-strong)] bg-white px-3 text-xs text-[var(--text-secondary)] hover:text-[var(--teal-700)] sm:min-h-8"
      onClick={onClick}
    >
      {children}
      <ChevronDown size={13} className={expanded ? 'rotate-180' : ''} />
    </button>
  );
}
