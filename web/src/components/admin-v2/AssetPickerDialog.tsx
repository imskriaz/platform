'use client';

import '@uppy/core/css/style.min.css';
import '@uppy/dashboard/css/style.min.css';
import '@uppy/image-editor/css/style.min.css';
import {
  type AdminAsset,
  useAdminAssets,
  useUploadAdminAsset,
} from '@alumnicommons/api-client';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@alumnicommons/ui';
import Uppy, { type UppyFile } from '@uppy/core';
import ImageEditor from '@uppy/image-editor';
import Dashboard from '@uppy/react/dashboard';
import { Check, ChevronLeft, ChevronRight, ImageIcon, Search } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useId, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  ASSET_PICKER_TABS,
  DEFAULT_ASSET_PICKER_RESTRICTIONS,
  type AssetPickerTab,
  assetPickerErrorMessage,
  assetPickerPage,
  assetPickerQuery,
  normalizeAssetPickerSearch,
} from './AssetPickerModel';

type PickerMeta = Record<string, never>;
type PickerBody = Record<string, unknown>;

// Uppy ships React 18 component declarations while the app runs React 19.
// Keep the integration typed at this boundary so a dependency declaration
// mismatch cannot invalidate an otherwise valid production build.
const DashboardComponent = Dashboard as unknown as ComponentType<Record<string, unknown>>;

export type AssetPickerDialogProps = {
  open: boolean;
  selectedID?: string | null;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  title: string;
  description: string;
  selectLabel: string;
  crop?: {
    aspectRatio: number;
    outputWidth: number;
    outputHeight: number;
  };
  onClose: () => void;
  onSelect: (asset: AdminAsset) => void;
};

/**
 * Shared image-asset workflow. The Media Library API remains the only asset
 * authority; Uppy is limited to local selection and browser-side editing.
 */
export function AssetPickerDialog({
  open,
  selectedID,
  triggerRef,
  title,
  description,
  selectLabel,
  crop,
  onClose,
  onSelect,
}: AssetPickerDialogProps) {
  const [tab, setTab] = useState<AssetPickerTab>('upload');
  const [selected, setSelected] = useState<AdminAsset>();
  const [uploaded, setUploaded] = useState<AdminAsset>();
  const [pending, setPending] = useState(false);
  const tabID = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setSelected(undefined);
    setUploaded(undefined);
    setPending(false);
    setTab('upload');
  }, [open]);

  const chosen = tab === 'upload' ? uploaded : selected;

  function selectTab(nextTab: AssetPickerTab) {
    if (pending) return;
    setTab(nextTab);
  }

  function moveTabFocus(currentIndex: number, direction: -1 | 1) {
    const nextIndex = (currentIndex + direction + ASSET_PICKER_TABS.length) % ASSET_PICKER_TABS.length;
    const nextTab = ASSET_PICKER_TABS[nextIndex];
    if (!nextTab) return;
    selectTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  }

  function close() {
    if (pending) return;
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        className="grid max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-3xl grid-rows-[auto_minmax(0,1fr)_auto] rounded-[2px] sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)]"
        closeDisabled={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef?.current?.focus();
        }}
      >
        <DialogHeader className="pb-0">
          <DialogTitle className="text-lg">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          <div className="-mx-5 mt-3 flex border-t border-slate-200" role="tablist" aria-label="Choose image source">
            {ASSET_PICKER_TABS.map((item, index) => (
              <button
                key={item.id}
                ref={(element) => { tabRefs.current[index] = element; }}
                id={`${tabID}-${item.id}-tab`}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                aria-controls={`${tabID}-${item.id}-panel`}
                tabIndex={tab === item.id ? 0 : -1}
                className={`min-h-11 border-b-2 px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)] ${
                  tab === item.id
                    ? 'border-[var(--teal-600)] text-[var(--teal-700)]'
                    : 'border-transparent text-slate-600 hover:text-slate-950'
                }`}
                disabled={pending}
                onClick={() => selectTab(item.id)}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    moveTabFocus(index, -1);
                  }
                  if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    moveTabFocus(index, 1);
                  }
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </DialogHeader>

        <DialogBody
          id={`${tabID}-${tab}-panel`}
          role="tabpanel"
          aria-labelledby={`${tabID}-${tab}-tab`}
          className="p-0"
        >
          {tab === 'upload' ? (
            <AssetImageUpload
              crop={crop}
              disabled={pending}
              onPendingChange={setPending}
              onUploaded={setUploaded}
            />
          ) : (
            <AssetImageLibrary
              selectedID={selected?.id ?? selectedID}
              onSelect={setSelected}
            />
          )}
        </DialogBody>

        <DialogFooter className="items-center gap-3 sm:justify-between">
          <p className="min-w-0 truncate text-xs text-slate-600" aria-live="polite">
            {chosen ? `Selected: ${chosen.file_name}` : 'Select or upload one image.'}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" disabled={pending} onClick={close}>Cancel</Button>
            <Button
              type="button"
              disabled={!chosen || pending}
              onClick={() => chosen && onSelect(chosen)}
            >
              {selectLabel}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssetImageUpload({
  crop,
  disabled,
  onPendingChange,
  onUploaded,
}: {
  crop?: AssetPickerDialogProps['crop'];
  disabled: boolean;
  onPendingChange: (pending: boolean) => void;
  onUploaded: (asset: AdminAsset | undefined) => void;
}) {
  const instanceID = useId().replaceAll(':', '-');
  const upload = useUploadAdminAsset();
  const [file, setFile] = useState<UppyFile<PickerMeta, PickerBody>>();
  const [editing, setEditing] = useState(false);
  const [altText, setAltText] = useState('');
  const [uploadedID, setUploadedID] = useState<string>();
  const hasCrop = crop !== undefined;
  const cropAspectRatio = crop?.aspectRatio;
  const cropOutputWidth = crop?.outputWidth;
  const cropOutputHeight = crop?.outputHeight;

  const uppy = useMemo(() => {
    const next = new Uppy<PickerMeta, PickerBody>({
      id: `asset-picker-${instanceID}`,
      autoProceed: false,
      allowMultipleUploadBatches: false,
      restrictions: {
        maxNumberOfFiles: 1,
        maxFileSize: DEFAULT_ASSET_PICKER_RESTRICTIONS.maxFileSize,
        allowedFileTypes: [...DEFAULT_ASSET_PICKER_RESTRICTIONS.editableMimeTypes],
      },
    });
    next.use(ImageEditor, {
      quality: 0.9,
      actions: {
        revert: true,
        rotate: true,
        granularRotate: true,
        flip: true,
        zoomIn: true,
        zoomOut: true,
        cropSquare: hasCrop,
        cropWidescreen: false,
        cropWidescreenVertical: false,
      },
      cropperOptions: cropAspectRatio && cropOutputWidth && cropOutputHeight ? {
        aspectRatio: cropAspectRatio,
        initialAspectRatio: cropAspectRatio,
        autoCropArea: 1,
        responsive: true,
        croppedCanvasOptions: {
          width: cropOutputWidth,
          height: cropOutputHeight,
          imageSmoothingEnabled: true,
          imageSmoothingQuality: 'high',
        },
      } : undefined,
    });
    return next;
  }, [cropAspectRatio, cropOutputHeight, cropOutputWidth, hasCrop, instanceID]);

  useEffect(() => {
    const refreshFile = () => {
      setFile(uppy.getFiles()[0]);
      setUploadedID(undefined);
      onUploaded(undefined);
    };
    const startEditing = () => setEditing(true);
    const finishEditing = () => {
      setEditing(false);
      refreshFile();
    };
    uppy.on('file-added', refreshFile);
    uppy.on('file-removed', refreshFile);
    uppy.on('file-editor:start', startEditing);
    uppy.on('file-editor:complete', finishEditing);
    uppy.on('file-editor:cancel', finishEditing);
    return () => {
      uppy.off('file-added', refreshFile);
      uppy.off('file-removed', refreshFile);
      uppy.off('file-editor:start', startEditing);
      uppy.off('file-editor:complete', finishEditing);
      uppy.off('file-editor:cancel', finishEditing);
      uppy.destroy();
    };
  }, [onUploaded, uppy]);

  useEffect(() => {
    onPendingChange(upload.isPending);
  }, [onPendingChange, upload.isPending]);

  async function uploadImage() {
    if (!file || editing || upload.isPending) return;
    if (file.isRemote || !file.data) return;
    const data = file.data;
    const contentType = file.type || data.type || 'application/octet-stream';
    const browserFile = data instanceof File
      ? data
      : new File([data], file.name, { type: contentType, lastModified: Date.now() });
    upload.mutate(
      { file: browserFile, altText },
      {
        onSuccess: (asset) => {
          setUploadedID(asset.id);
          onUploaded(asset);
        },
      },
    );
  }

  return (
    <div className="asset-picker-upload bg-slate-50">
      <div className="px-4 py-5 sm:px-6 sm:py-6">
        <div className={`mx-auto w-full transition-[max-width] ${file ? 'max-w-2xl' : 'max-w-lg'}`}>
          <DashboardComponent
            uppy={uppy}
            className={file ? 'asset-picker-dashboard asset-picker-dashboard--active' : 'asset-picker-dashboard'}
            width="100%"
            height={file ? 420 : 248}
            autoOpen="imageEditor"
            disabled={disabled}
            disableStatusBar
            hideUploadButton
            proudlyDisplayPoweredByUppy={false}
            note="JPEG, PNG, or WebP · maximum 10 MB"
            singleFileFullScreen
            theme="light"
          />
          {!file && (
            <p className="mt-3 text-center text-xs leading-5 text-slate-500">
              For a sharp Site Icon, use a square image at least 512 × 512 pixels.
            </p>
          )}
        </div>
      </div>
      {file && (
        <div className="grid gap-3 border-t border-slate-200 bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:px-6">
          <label className="grid gap-1 text-sm font-medium text-slate-700">
            Alternative text <span className="font-normal text-slate-500">(optional)</span>
            <Input
              value={altText}
              maxLength={500}
              disabled={disabled || Boolean(uploadedID)}
              placeholder="Describe the image if it conveys meaning"
              onChange={(event) => setAltText(event.target.value)}
            />
          </label>
          <Button
            type="button"
            disabled={editing || upload.isPending || Boolean(uploadedID)}
            onClick={uploadImage}
          >
            {uploadedID ? 'Uploaded' : upload.isPending ? 'Uploading…' : editing ? 'Finish editing first' : 'Upload image'}
          </Button>
          {upload.error && (
            <p className="border-l-4 border-red-600 bg-red-50 px-3 py-2 text-sm text-red-900 sm:col-span-2" role="alert">
              {assetPickerErrorMessage(upload.error, 'upload')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function AssetImageLibrary({
  selectedID,
  onSelect,
}: {
  selectedID?: string | null;
  onSelect: (asset: AdminAsset) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const query = useAdminAssets(assetPickerQuery(search, offset));
  const page = assetPickerPage(offset, query.data?.page.total ?? 0);
  const hasItems = Boolean(query.data?.items.length);

  return (
    <div className={`flex min-h-[240px] flex-col ${
      hasItems
        ? 'h-[min(440px,calc(100dvh-13rem))]'
        : 'h-[min(300px,calc(100dvh-13rem))]'
    }`}>
      <form
        className="flex gap-2 border-b border-slate-200 bg-slate-50 p-3"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(normalizeAssetPickerSearch(searchInput));
          setOffset(0);
        }}
      >
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search Media Library</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            type="search"
            className="pl-9"
            value={searchInput}
            maxLength={DEFAULT_ASSET_PICKER_RESTRICTIONS.maxSearchLength}
            placeholder="Search images"
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>
        <Button type="submit" variant="outline">Search</Button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        {query.isLoading && <LibraryMessage message="Loading Media Library…" />}
        {query.error && (
          <div className="grid min-h-48 place-items-center text-center">
            <div>
              <p className="text-sm text-red-800" role="alert">{assetPickerErrorMessage(query.error, 'library')}</p>
              <Button type="button" variant="outline" className="mt-3" onClick={() => query.refetch()}>Try again</Button>
            </div>
          </div>
        )}
        {query.data?.items.length === 0 && (
          <LibraryMessage message={search ? 'No images match this search.' : 'No images have been uploaded yet. Use Upload files to add one.'} />
        )}
        {query.data && query.data.items.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7">
            {query.data.items.map((asset) => {
              const active = selectedID === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  aria-pressed={active}
                  className={`group relative aspect-square overflow-hidden border-2 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] focus-visible:ring-offset-2 ${
                    active ? 'border-[var(--teal-600)]' : 'border-transparent hover:border-slate-400'
                  }`}
                  onClick={() => onSelect(asset)}
                >
                  <Image unoptimized src={asset.content_url} alt={asset.alt_text || ''} fill sizes="(max-width: 640px) 45vw, 140px" className="object-cover" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-slate-950/75 px-2 py-1 text-left text-[11px] text-white">{asset.file_name}</span>
                  {active && <span className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-[var(--teal-600)] text-white"><Check size={15} aria-hidden="true" /></span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {query.data && query.data.page.total > 0 && (
        <div className="flex min-h-12 items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 text-xs text-slate-600">
          <span>{page.first}–{page.last} of {query.data.page.total}</span>
          <div className="flex gap-1">
            <Button type="button" size="icon" variant="outline" aria-label="Previous images" disabled={page.previousOffset === null} onClick={() => page.previousOffset !== null && setOffset(page.previousOffset)}><ChevronLeft size={17} /></Button>
            <Button type="button" size="icon" variant="outline" aria-label="Next images" disabled={page.nextOffset === null} onClick={() => page.nextOffset !== null && setOffset(page.nextOffset)}><ChevronRight size={17} /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function LibraryMessage({ message }: { message: string }) {
  return (
    <div className="grid min-h-48 place-items-center text-center text-sm text-slate-600">
      <div>
        <ImageIcon className="mx-auto mb-3 size-9 text-slate-400" aria-hidden="true" />
        <p>{message}</p>
      </div>
    </div>
  );
}
