'use client';

import { AdminFormControl, Button } from '@platform/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { addressTypeField, urlAliasField } from './settingsFieldDefinitions';
import { localizeAdminField, useAdminTranslations } from './adminLocalization';
import { changeSiteAddress, siteAddresses, type AddressType, type SiteAddresses } from './SiteAddressModel';

const MAX_URL_ALIASES = 20;

export function SiteURLAliasesEditor({ value, protectedURL, primaryEditable = true, disabled = false, onChange }: {
  value: SiteAddresses;
  protectedURL?: string;
  primaryEditable?: boolean;
  disabled?: boolean;
  onChange: (value: SiteAddresses) => void;
}) {
  const __ = useAdminTranslations();
  const editor = useRef<HTMLFieldSetElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const changeTypeOrRemove = (index: number, type: AddressType | null) => {
    if (disabled || !editor.current) return;
    if (type !== null && siteAddresses(value)[index]?.type === type) return;
    const next = changeSiteAddress(value, index, type === null ? null : { type }, protectedURL, primaryEditable);
    if (next === value) return;
    const address = siteAddresses(value)[index];
    flushSync(() => onChange(next));
    const renderedRows = [...(editor.current?.querySelectorAll<HTMLElement>('[data-site-address]') ?? [])];
    if (type !== null) {
      const moved = renderedRows.find((row) => row.dataset.siteAddress === address.url && row.dataset.siteAddressType === type);
      (moved?.querySelector<HTMLElement>('select:not(:disabled)') ?? moved?.querySelector<HTMLElement>('input:not(:disabled)'))?.focus();
      return;
    }
    // Removing a row keeps keyboard navigation inside the editor.
    const remaining = [...renderedRows.slice(index), ...renderedRows.slice(0, index).reverse()];
    const control = remaining.map((row) => row.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled)')).find(Boolean);
    (control ?? addButton.current)?.focus();
  };
  const rows = siteAddresses(value);
  const alternateCount = rows.length - 1;
  const options = [
    ...(primaryEditable && value.url !== protectedURL ? [{ label: __('Primary'), value: 'primary' }] : []),
    { label: __('Alias'), value: 'alias' },
    { label: __('Redirect'), value: 'redirect' },
  ];
  return (
    <fieldset ref={editor} className="col-span-12 grid min-w-0 gap-3" disabled={disabled}>
      <legend className="sr-only">{__('Address')}</legend>
      <div className="grid min-w-0 gap-3">
        {rows.map((row, index) => {
          const protectedRow = row.url === protectedURL;
          const locked = protectedRow || (row.type === 'primary' && !primaryEditable);
          return (
            <div data-site-address={row.url} data-site-address-type={row.type} className="grid min-w-0 grid-cols-12 items-end gap-2" key={`${row.type}.${index}`}>
              <div className="col-span-12 min-w-0 sm:col-span-8">
                <AdminFormControl
                  disabled={disabled || locked}
                  field={localizeAdminField({ ...urlAliasField, key: `site_address.${index}`, general: { ...urlAliasField.general, label: index === 0 ? __('Primary address') : __('Address {number}', { number: index + 1 }), description: '' } }, __)}
                  value={row.url}
                  onChange={(url) => onChange(changeSiteAddress(value, index, { url: typeof url === 'string' ? url : '' }, protectedURL, primaryEditable))}
                />
              </div>
              <div className="col-span-10 min-w-0 sm:col-span-3">
                <AdminFormControl
                  disabled={disabled || locked || row.type === 'primary'}
                  field={localizeAdminField({ ...addressTypeField, key: `site_address_type.${index}` }, __)}
                  options={row.type === 'primary' ? [{ label: __('Primary'), value: 'primary' }] : options}
                  value={row.type}
                  onChange={(type) => changeTypeOrRemove(index, type as AddressType)}
                />
              </div>
              <div className="col-span-2 flex justify-end sm:col-span-1">
                {row.type !== 'primary' && !protectedRow && (
                  <Button aria-label={__('Remove address {number}', { number: index + 1 })} className="h-11 w-11 shrink-0 p-0" disabled={disabled} type="button" variant="outline" onClick={() => changeTypeOrRemove(index, null)}>
                    <Trash2 aria-hidden="true" size={16} />
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <Button ref={addButton} className="h-11 w-fit" disabled={disabled || alternateCount >= MAX_URL_ALIASES} type="button" variant="outline" onClick={() => onChange({ ...value, url_aliases: [...value.url_aliases, ''] })}>
        <Plus aria-hidden="true" size={16} />
        {__('Add address')}
      </Button>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">{__('{count} of {maximum} alternate addresses used.', { count: alternateCount, maximum: MAX_URL_ALIASES })}</p>
    </fieldset>
  );
}
