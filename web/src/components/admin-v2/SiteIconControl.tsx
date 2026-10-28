'use client';

import { ImageIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { AssetPickerDialog } from './AssetPickerDialog';
import { useAdminTranslations } from './adminLocalization';

export function SiteIconControl({
  disabled = false,
  iconAssetID,
  iconURL,
  settingsURL,
  onChange,
}: {
  disabled?: boolean;
  iconAssetID: string | null;
  iconURL: string | null;
  settingsURL?: string;
  onChange?: (iconAssetID: string | null) => void;
}) {
  const __ = useAdminTranslations();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedIcon, setSelectedIcon] = useState<{ id: string; content_url: string }>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const editable = onChange !== undefined;
  const previewURL = selectedIcon?.id === iconAssetID ? selectedIcon.content_url : iconURL;

  const preview = (
    <span className="grid size-full place-items-center overflow-hidden bg-[var(--surface-2)]">
      {previewURL ? (
        <img
          loading="lazy" decoding="async"
          alt={__('Current Site Icon')}
          className="size-full object-cover"
          height={96}
          src={previewURL}
          width={96}
        />
      ) : (
        <ImageIcon aria-hidden="true" className="size-6 text-[var(--text-muted)]" />
      )}
    </span>
  );

  return (
    <>
      <div className="grid content-start gap-1.5 text-sm text-[var(--text-primary)]">
        <span className="font-semibold">{__('Site Icon')}</span>
        {editable ? (
          <button
            ref={triggerRef}
            aria-label={__(iconAssetID ? 'Change Site Icon' : 'Choose Site Icon')}
            className="group relative aspect-square w-full max-w-24 overflow-hidden rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface)] text-left transition-colors hover:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={disabled}
            type="button"
            onClick={() => setPickerOpen(true)}
          >
            {preview}
            <span className="absolute inset-x-0 bottom-0 bg-[var(--admin-theme-surface-navigation)] px-1.5 py-1 text-center text-[11px] font-medium leading-4 text-[var(--admin-theme-text-inverse)]">
              {__(iconAssetID ? 'Change' : 'Choose')}
            </span>
          </button>
        ) : (
          settingsURL ? (
            <a
              aria-label={__('Settings')}
              className="block aspect-square w-full max-w-24 overflow-hidden rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface)] transition-colors hover:border-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2"
              href={settingsURL}
            >
              {preview}
            </a>
          ) : <span className="aspect-square w-full max-w-24 overflow-hidden rounded-[var(--site-control-radius)] border border-[var(--border-strong)] bg-[var(--surface)]">{preview}</span>
        )}
        {editable && iconAssetID && (
          <button
            className="min-h-11 min-w-11 w-fit rounded-[var(--site-control-radius)] text-xs text-[var(--danger)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={disabled}
            type="button"
            onClick={() => {
              setSelectedIcon(undefined);
              onChange(null);
            }}
          >
            {__('Remove Site Icon')}
          </button>
        )}
      </div>

      {editable && (
        <AssetPickerDialog
          crop={{ aspectRatio: 1, outputWidth: 512, outputHeight: 512 }}
          description={__("Upload a new image or choose one from this Site's Media Library.")}
          open={pickerOpen}
          selectedID={iconAssetID}
          selectLabel={__('Use as Site Icon')}
          title={__('Choose a Site Icon')}
          triggerRef={triggerRef}
          onClose={() => setPickerOpen(false)}
          onSelect={(asset) => {
            setSelectedIcon(asset);
            onChange(asset.id);
            setPickerOpen(false);
          }}
        />
      )}
    </>
  );
}
