'use client';

import { AdminFormControl, Button } from '@alumnicommons/ui';
import { Plus, Trash2 } from 'lucide-react';
import { urlAliasField } from './settingsFieldDefinitions';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';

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
  const __ = useAdminTranslations();
  return (
    <fieldset className="grid gap-2 sm:col-span-2" disabled={disabled}>
      <legend className="text-sm font-semibold text-slate-700">{__('URL aliases')}</legend>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        {__('Add any alternate addresses for this Site, including the full address and path prefix.')}
      </p>
      {aliases.length === 0 ? (
        <p className="border border-dashed border-[var(--border-strong)] px-3 py-2.5 text-sm text-[var(--text-secondary)]">
          {__('No alternate addresses.')}
        </p>
      ) : (
        <div className="grid gap-2">
          {aliases.map((alias, index) => (
            <div className="flex items-center gap-2" key={index}>
              <div className="min-w-0 flex-1 font-mono">
                <AdminFormControl
                  field={localizeAdminField(aliasField(index, __), __)}
                  value={alias}
                  onChange={(value) => {
                    const next = [...aliases];
                    next[index] = typeof value === 'string' ? value : '';
                    onChange(next);
                  }}
                />
              </div>
              <Button
                aria-label={__('Remove URL alias {number}', { number: index + 1 })}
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
        {__('Add URL alias')}
      </Button>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">
        {__('{count} of {maximum} alternate addresses used.', { count: aliases.length, maximum: MAX_URL_ALIASES })}
      </p>
    </fieldset>
  );
}

function aliasField(index: number, __: ReturnType<typeof useAdminTranslations>) {
  return {
    ...urlAliasField,
    key: `url_alias.${index + 1}`,
    general: {
      ...urlAliasField.general,
      label: __('URL alias {number}', { number: index + 1 }),
      label_visibility: 'hidden' as const,
    },
  };
}
