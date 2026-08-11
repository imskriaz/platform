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
    <div className="-mx-5 -mt-5 mb-5 sm:-mx-6 sm:-mt-6">
      <div className="flex justify-end">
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
          className="border-b border-[var(--border-strong)] bg-white px-5 py-4 text-sm text-[var(--text-secondary)] shadow-sm sm:px-6"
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
