'use client';

import '@uppy/core/css/style.min.css';
import '@uppy/dashboard/css/style.min.css';
import '@uppy/image-editor/css/style.min.css';
import {
  type AdminAsset,
  useAdminAssets,
  useUploadAdminAsset,
} from '@platform/api-client';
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@platform/ui';
import Uppy, { type UppyFile } from '@uppy/core';
import ImageEditor from '@uppy/image-editor';
import Dashboard from '@uppy/react/dashboard';
import { Check, ChevronLeft, ChevronRight, ImageIcon, Search, Video } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ComponentType } from 'react';
import {
  ASSET_PICKER_TABS,
  DEFAULT_ASSET_PICKER_RESTRICTIONS,
  type AssetPickerKind,
  type AssetPickerTab,
  assetPickerErrorMessage,
  assetPickerPage,
  assetPickerPreview,
  assetPickerQuery,
  normalizeAssetPickerSearch,
} from './AssetPickerModel';
import { useAdminTranslations } from './adminLocalization';
import { useSiteHref } from '@/components/SitePathProvider';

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
  kind?: AssetPickerKind;
  crop?: {
    aspectRatio: number;
    outputWidth: number;
    outputHeight: number;
  };
  onClose: () => void;
  onSelect: (asset: AdminAsset) => void;
};

/**
 * Shared asset workflow. The Media Library API remains the only asset
 * authority; Uppy is limited to local selection and browser-side editing.
 */
export function AssetPickerDialog({
  open,
  selectedID,
  triggerRef,
  title,
  description,
  selectLabel,
  kind = 'image',
  crop,
  onClose,
  onSelect,
}: AssetPickerDialogProps) {
  const __ = useAdminTranslations();
  const [tab, setTab] = useState<AssetPickerTab>('upload');
  const [selected, setSelected] = useState<AdminAsset>();
  const [uploaded, setUploaded] = useState<AdminAsset>();
  const [pending, setPending] = useState(false);
  const [libraryKind, setLibraryKind] = useState<'image' | 'video'>('image');

  useEffect(() => {
    if (!open) return;
    setSelected(undefined);
    setUploaded(undefined);
    setPending(false);
    setLibraryKind('image');
    setTab('upload');
  }, [open]);

  const chosen = tab === 'upload' ? uploaded : selected;

  function close() {
    if (pending) return;
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        className="asset-picker-dialog h-[calc(100dvh-1rem)] max-h-[760px] w-[calc(100%-1rem)] max-w-[1480px] sm:h-[calc(100dvh-3rem)] sm:w-[calc(100%-3rem)]"
        closeDisabled={pending}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef?.current?.focus();
        }}
      >
        <Tabs className="flex min-h-0 flex-1 flex-col" value={tab} onValueChange={(next) => !pending && setTab(next as AssetPickerTab)}>
          <DialogHeader className="border-b-0 pb-3">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <TabsList
            aria-label={`${__('Choose')} ${__(kind === 'media' ? 'media' : kind)} ${__('source')}`}
            className="shrink-0 border-y border-[var(--border)] border-b-[var(--border)] bg-[var(--surface-2)] px-5"
          >
            {ASSET_PICKER_TABS.map((item) => <TabsTrigger key={item.id} disabled={pending} value={item.id}>{__(item.label)}</TabsTrigger>)}
          </TabsList>

          {ASSET_PICKER_TABS.map((item) => <TabsContent key={item.id} className="min-h-0 flex-1 overflow-hidden" value={item.id}>
            {tab === item.id && <DialogBody className="h-full p-0">
          {tab === 'upload' ? (
            <AssetUpload
              kind={kind}
              crop={crop}
              disabled={pending}
              onPendingChange={setPending}
              onUploaded={setUploaded}
            />
          ) : (
            <AssetImageLibrary
              kind={kind === 'media' ? libraryKind : kind}
              mediaKind={kind === 'media' ? libraryKind : undefined}
              onMediaKindChange={kind === 'media' ? (nextKind) => {
                setLibraryKind(nextKind);
                setSelected(undefined);
              } : undefined}
              selectedID={selected?.id ?? selectedID}
              onSelect={setSelected}
            />
          )}
            </DialogBody>}
          </TabsContent>)}
        </Tabs>

        <DialogFooter className="min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 truncate text-xs text-[var(--text-secondary)] sm:flex-1" title={chosen?.file_name} aria-live="polite">
            {chosen ? `${__('Selected')}: ${chosen.file_name}` : `${__('Select or upload one')} ${__(kind === 'media' ? 'image or video' : kind)}.`}
          </p>
          <div className="flex min-w-0 flex-wrap justify-end gap-2 sm:shrink-0">
            <Button type="button" variant="outline" disabled={pending} onClick={close}>{__('Cancel')}</Button>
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

function AssetUpload({
  kind,
  crop,
  disabled,
  onPendingChange,
  onUploaded,
}: {
  kind: AssetPickerKind;
  crop?: AssetPickerDialogProps['crop'];
  disabled: boolean;
  onPendingChange: (pending: boolean) => void;
  onUploaded: (asset: AdminAsset | undefined) => void;
}) {
  const __ = useAdminTranslations();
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
    const video = kind === 'video';
    const media = kind === 'media';
    const next = new Uppy<PickerMeta, PickerBody>({
      id: `asset-picker-${instanceID}`,
      autoProceed: false,
      allowMultipleUploadBatches: false,
      locale: uppyLocale(__),
      restrictions: {
        maxNumberOfFiles: 1,
        maxFileSize: video || media ? 32 * 1024 * 1024 : DEFAULT_ASSET_PICKER_RESTRICTIONS.maxFileSize,
        allowedFileTypes: media
          ? [...DEFAULT_ASSET_PICKER_RESTRICTIONS.editableMimeTypes, 'video/mp4', 'video/webm']
          : video
            ? ['video/mp4', 'video/webm']
            : [...DEFAULT_ASSET_PICKER_RESTRICTIONS.editableMimeTypes],
      },
    });
    if (kind !== 'video') next.use(ImageEditor, {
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
  }, [cropAspectRatio, cropOutputHeight, cropOutputWidth, hasCrop, instanceID, kind, __]);

  useEffect(() => {
    // Own one synchronous preview so Dashboard teardown cannot leave a thumbnail task behind.
    const preview = assetPickerPreview();
    const refreshFile = () => {
      const selected = uppy.getFiles()[0];
      const url = preview(selected && !selected.isRemote ? selected.data : undefined);
      if (selected) uppy.setFileState(selected.id, { preview: url });
      setFile(uppy.getFiles()[0]);
      setUploadedID(undefined);
      onUploaded(undefined);
    };
    const startEditing = () => setEditing(true);
    const finishEditing = () => {
      uppy.getPlugin('ImageEditor')?.stop();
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
      preview();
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

  const imageFile = kind === 'image' || (kind === 'media' && file?.type?.startsWith('image/'));

  return (
    <div className="asset-picker-upload flex h-full min-h-[320px] flex-col bg-[var(--surface)]">
      <div className="flex min-h-0 flex-1 items-center justify-center p-4 sm:p-6">
        <div className={`w-full transition-[max-width] ${file ? 'max-w-3xl' : 'max-w-xl'}`}>
          <DashboardComponent
            uppy={uppy}
            className={file ? 'asset-picker-dashboard asset-picker-dashboard--active' : 'asset-picker-dashboard'}
            width="100%"
            height={file ? 420 : 320}
            disabled={disabled}
            disableStatusBar
            disableThumbnailGenerator
            hideUploadButton
            proudlyDisplayPoweredByUppy={false}
            note={kind === 'media' ? 'JPEG, PNG, WebP, MP4, or WebM · maximum 32 MB' : kind === 'video' ? 'MP4 or WebM · maximum 32 MB' : 'JPEG, PNG, or WebP · maximum 10 MB'}
            singleFileFullScreen
            theme="light"
          />
        </div>
      </div>
      {file && (
        <div className="grid gap-3 border-t border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:px-6">
          {imageFile && <label className="grid gap-1 text-sm font-medium text-[var(--text-primary)]">
            {__('Alternative text')} <span className="font-normal text-[var(--text-secondary)]">({__('optional')})</span>
            <Input
              value={altText}
              maxLength={500}
              disabled={disabled || Boolean(uploadedID)}
              placeholder={__('Describe the image if it conveys meaning')}
              onChange={(event) => setAltText(event.target.value)}
            />
          </label>}
          <Button
            type="button"
            disabled={editing || upload.isPending || Boolean(uploadedID)}
            onClick={uploadImage}
          >
            {uploadedID ? __('Uploaded') : upload.isPending ? __('Uploading…') : editing ? __('Finish editing first') : `${__('Upload')} ${__(kind === 'media' ? 'media' : kind)}`}
          </Button>
          {upload.error && (
            <p className="border-l-4 border-[var(--danger-border)] bg-[var(--danger-surface)] px-3 py-2 text-sm text-[var(--danger)] sm:col-span-2" role="alert">
              {__(assetPickerErrorMessage(upload.error, 'upload', kind))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function AssetImageLibrary({
  kind,
  mediaKind,
  onMediaKindChange,
  selectedID,
  onSelect,
}: {
  kind: 'image' | 'video';
  mediaKind?: 'image' | 'video';
  onMediaKindChange?: (kind: 'image' | 'video') => void;
  selectedID?: string | null;
  onSelect: (asset: AdminAsset) => void;
}) {
  const __ = useAdminTranslations();
  const siteHref = useSiteHref();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const query = useAdminAssets(assetPickerQuery(search, offset, kind));
  const page = assetPickerPage(offset, query.data?.page.total ?? 0);

  return (
    <div className="flex h-full min-h-[320px] flex-col">
      <form
        className="flex gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] p-3"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(normalizeAssetPickerSearch(searchInput));
          setOffset(0);
        }}
      >
        {mediaKind && onMediaKindChange && (
          <label className="sr-only" htmlFor="asset-picker-media-kind">{__('Media type')}</label>
        )}
        {mediaKind && onMediaKindChange && (
          <select
            id="asset-picker-media-kind"
            className="h-10 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-sm"
            value={mediaKind}
            onChange={(event) => onMediaKindChange(event.target.value as 'image' | 'video')}
          >
            <option value="image">{__('Images')}</option>
            <option value="video">{__('Videos')}</option>
          </select>
        )}
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{__('Search Media Library')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
          <Input
            type="search"
            className="pl-9"
            value={searchInput}
            maxLength={DEFAULT_ASSET_PICKER_RESTRICTIONS.maxSearchLength}
            placeholder={`${__('Search')} ${__(kind === 'image' ? 'images' : 'videos')}`}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </label>
        <Button type="submit" variant="outline">{__('Search')}</Button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        {query.isLoading && <LibraryMessage message={__('Loading Media Library…')} />}
        {query.error && (
          <div className="grid min-h-48 place-items-center text-center">
            <div>
              <p className="text-sm text-[var(--danger)]" role="alert">{__(assetPickerErrorMessage(query.error, 'library', kind))}</p>
              <Button type="button" variant="outline" className="mt-3" onClick={() => query.refetch()}>{__('Try again')}</Button>
            </div>
          </div>
        )}
        {query.data?.items.length === 0 && (
          <LibraryMessage message={__(search ? `No ${kind}s match this search.` : `No ${kind}s have been uploaded yet. Use Upload files to add one.`)} />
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
                  className={`group relative aspect-square overflow-hidden border-2 bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] focus-visible:ring-offset-2 ${
                    active ? 'border-[var(--teal-600)]' : 'border-transparent hover:border-[var(--border)]'
                  }`}
                  onClick={() => onSelect(asset)}
                >
                  {asset.kind === 'video'
                    ? <span className="grid size-full place-items-center bg-[var(--admin-theme-surface-navigation)] text-[var(--admin-theme-text-inverse)]"><Video className="size-9" aria-hidden="true" /></span>
                    : <img src={siteHref(asset.content_url)} alt={asset.alt_text || ''} sizes="(max-width: 640px) 45vw, 140px" className="absolute inset-0 size-full object-cover" />}
                  <span className="absolute inset-x-0 bottom-0 truncate bg-[color-mix(in_srgb,var(--admin-theme-surface-topbar)_75%,transparent)] px-2 py-1 text-left text-[11px] text-[var(--admin-theme-text-inverse)]">{asset.file_name}</span>
                  {active && <span className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-[var(--accent-strong)] text-[var(--on-accent)]"><Check size={15} aria-hidden="true" /></span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {query.data && query.data.page.total > 0 && (
        <div className="flex min-h-12 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 text-xs text-[var(--text-secondary)]">
          <span>{page.first}–{page.last} {__('of')} {query.data.page.total}</span>
          <div className="flex gap-1">
            <Button type="button" size="icon" variant="outline" aria-label={__('Previous media')} disabled={page.previousOffset === null} onClick={() => page.previousOffset !== null && setOffset(page.previousOffset)}><ChevronLeft size={17} /></Button>
            <Button type="button" size="icon" variant="outline" aria-label={__('Next media')} disabled={page.nextOffset === null} onClick={() => page.nextOffset !== null && setOffset(page.nextOffset)}><ChevronRight size={17} /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

function LibraryMessage({ message }: { message: string }) {
  return (
    <div className="grid min-h-48 place-items-center text-center text-sm text-[var(--text-secondary)]">
      <div>
        <ImageIcon className="mx-auto mb-3 size-9 text-[var(--text-secondary)]" aria-hidden="true" />
        <p>{message}</p>
      </div>
    </div>
  );
}

function uppyLocale(translate: (message: string) => string) {
  return {
    strings: {
      addMore: translate('Add more'),
      browse: translate('browse'),
      browseFiles: translate('browse files'),
      cancel: translate('Cancel'),
      dropPasteFiles: `${translate('Drop files here or')} %{browseFiles}`,
      editFile: translate('Edit file'),
      removeFile: translate('Remove file'),
      upload: translate('Upload'),
      uploadComplete: translate('Upload complete'),
      uploadFailed: translate('Upload failed'),
    },
    pluralize: (count: number) => count === 1 ? 0 : 1,
  };
}
