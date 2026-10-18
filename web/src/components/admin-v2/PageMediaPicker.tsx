'use client';

import type { AdminAsset } from '@platform/api-client';
import { Button } from '@platform/ui';
import { ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AssetPickerDialog } from './AssetPickerDialog';
import { useAdminTranslations } from './adminLocalization';
import { pageImageSelection, type PageImageSelection } from './PageMediaPickerModel';

export type PageMediaPickerProps = Readonly<{
  disabled?: boolean;
  selectionKey?: string;
  onSelect: (image: PageImageSelection) => void;
}>;

export function PageMediaPicker({ disabled = false, selectionKey = '', onSelect }: PageMediaPickerProps) {
  const __ = useAdminTranslations();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sessionRef = useRef<{ key: string } | null>(null);
  const [session, setSession] = useState<{ key: string } | null>(null);
  const [invalidSelection, setInvalidSelection] = useState(false);
  const open = !disabled && session !== null && session.key === selectionKey;

  useEffect(() => () => { sessionRef.current = null; }, []);
  useEffect(() => {
    if (!disabled && (!session || session.key === selectionKey)) return;
    sessionRef.current = null;
    setSession(null);
    setInvalidSelection(false);
  }, [disabled, selectionKey, session]);

  function close() {
    sessionRef.current = null;
    setSession(null);
    setInvalidSelection(false);
  }

  function select(asset: AdminAsset) {
    if (!open || sessionRef.current !== session) return;
    let image: PageImageSelection;
    try { image = pageImageSelection(asset); }
    catch { close(); setInvalidSelection(true); return; }
    close();
    onSelect(image);
  }

  return (
    <div className="grid gap-2">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          const next = { key: selectionKey };
          sessionRef.current = next;
          setInvalidSelection(false);
          setSession(next);
        }}
      >
        <ImageIcon aria-hidden="true" className="size-4" />
        {__('Choose image')}
      </Button>
      {invalidSelection && <p role="alert" className="text-sm text-[var(--danger)]">{__('Choose an available image.')}</p>}
      <AssetPickerDialog
        open={open}
        kind="image"
        title={__('Choose image')}
        description={__('Upload an image or choose one from the Site Media Library.')}
        selectLabel={__('Insert into content')}
        triggerRef={triggerRef}
        onClose={close}
        onSelect={select}
      />
    </div>
  );
}

export function PageImagePicker({
  value,
  disabled,
  selectionKey,
  onChange,
}: Readonly<{
  value: Readonly<{ src: string; alt: string; decorative: boolean }>;
  disabled?: boolean;
  selectionKey?: string;
  onChange: (content: Record<string, unknown>) => void;
}>) {
  return <PageMediaPicker disabled={disabled} selectionKey={selectionKey} onSelect={(image) => onChange({ ...value, ...image })} />;
}
