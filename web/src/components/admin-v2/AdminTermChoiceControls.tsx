import { adminTermFieldLimits } from '@platform/api-client/validation';
import { Button, Input } from '@platform/ui';
import { AdminListPagination } from './AdminList';
import { useAdminTranslations } from './adminLocalization';
import type { useAdminTermChoices } from './adminTermChoices';

export function AdminTermChoiceControls({ choices, taxonomy, disabled = false, label: choiceLabel }: {
  choices: ReturnType<typeof useAdminTermChoices>; taxonomy: 'category' | 'tag'; disabled?: boolean; label?: string;
}) {
  const __ = useAdminTranslations();
  const label = choiceLabel ?? (taxonomy === 'category' ? 'Categories' : 'Tags');
  return <div className="grid min-w-0 gap-2">
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Input aria-label={`${__('Search')} ${__(label)}`} className="min-w-0 flex-1" value={choices.input}
        maxLength={adminTermFieldLimits.search * 2} disabled={disabled || !choices.enabled}
        onChange={event => choices.setInput(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); choices.search(); }
        }} />
      <Button type="button" size="sm" variant="outline" disabled={disabled || !choices.enabled} onClick={choices.search}>{__('Search')}</Button>
    </div>
    {choices.page.data && <AdminListPagination label={label} limit={100} offset={choices.offset}
      total={choices.page.data.page.total} maximumOffset={adminTermFieldLimits.offset}
      disabled={disabled || choices.loading}
      onOffsetChange={offset => { if (!disabled) choices.setOffset(offset); }} embedded />}
    {(choices.error || choices.unavailableCurrent) && <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--danger)]" role="alert">
      <span>{__(taxonomy === 'category' ? 'Categories could not be loaded.' : 'Tags could not be loaded.')}</span>
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={choices.retry}>{__('Try again')}</Button>
    </div>}
  </div>;
}
