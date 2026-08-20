'use client';

import { Button, Input } from '@alumnicommons/ui';
import { Plus, Trash2 } from 'lucide-react';

const MAX_URL_ALIASES = 20;

export function SiteURLAliasesEditor({
  aliases,
  disabled = false,
  onChange,
}: {
  aliases: string[];
  disabled?: boolean;
  onChange: (aliases: string[]) => void;
}) {
  return (
    <fieldset className="grid gap-2 sm:col-span-2" disabled={disabled}>
      <legend className="text-sm font-semibold text-slate-700">URL aliases</legend>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        Optional alternate addresses redirect to the canonical Site URL. Include the full
        address and any path prefix.
      </p>
      {aliases.length === 0 ? (
        <p className="border border-dashed border-[var(--border-strong)] px-3 py-2.5 text-sm text-[var(--text-secondary)]">
          No alternate addresses.
        </p>
      ) : (
        <div className="grid gap-2">
          {aliases.map((alias, index) => (
            <div className="flex items-center gap-2" key={index}>
              <label className="min-w-0 flex-1">
                <span className="sr-only">URL alias {index + 1}</span>
                <Input
                  aria-label={`URL alias ${index + 1}`}
                  autoComplete="url"
                  className="h-11 font-mono text-sm sm:h-10"
                  inputMode="url"
                  maxLength={2300}
                  placeholder="https://community.example.org"
                  required
                  value={alias}
                  onChange={(event) => {
                    const next = [...aliases];
                    next[index] = event.target.value;
                    onChange(next);
                  }}
                />
              </label>
              <Button
                aria-label={`Remove URL alias ${index + 1}`}
                className="size-11 shrink-0 p-0 text-red-700 sm:size-10"
                type="button"
                variant="outline"
                onClick={() => onChange(aliases.filter((_, aliasIndex) => aliasIndex !== index))}
              >
                <Trash2 aria-hidden="true" size={16} />
              </Button>
            </div>
          ))}
        </div>
      )}
      <Button
        className="h-11 w-fit sm:h-10"
        disabled={disabled || aliases.length >= MAX_URL_ALIASES}
        type="button"
        variant="outline"
        onClick={() => onChange([...aliases, ''])}
      >
        <Plus aria-hidden="true" size={16} />
        Add URL alias
      </Button>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        {aliases.length} of {MAX_URL_ALIASES} alternate addresses used.
      </p>
    </fieldset>
  );
}
