'use client';

import {
  ApiError,
  type AdminAsset,
  type AdminAssetKindFilter,
  type AssetStatus,
  useAdminAssets,
  useDeleteAdminAsset,
  useUpdateAdminAsset,
  useUpdateAdminAssetState,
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
  ErrorState,
  Input,
} from '@alumnicommons/ui';
import { File, Image as ImageIcon, Upload } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import {
  AdminListBottomControls,
  AdminListEmpty,
  AdminListFilters,
  AdminListPagination,
  AdminListSearch,
  AdminListTable,
  AdminListTableHead,
  AdminListTableRow,
  AdminListToolbar,
} from './AdminList';
import { AdminWorkspace } from './AdminWorkspace';

const allowedFileTypes = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.txt,.md,.csv,.zip,.docx,.xlsx,.pptx';

export function MediaWorkspace() {
  const [offset, setOffset] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [kind, setKind] = useState<AdminAssetKindFilter>('all');
  const [status, setStatus] = useState<AssetStatus>('active');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editAsset, setEditAsset] = useState<AdminAsset>();
  const [deleteAsset, setDeleteAsset] = useState<AdminAsset>();
  const [notice, setNotice] = useState('');
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const bulkSelectRef = useRef<HTMLSelectElement>(null);
  const bottomBulkSelectRef = useRef<HTMLSelectElement>(null);
  const allFilterRef = useRef<HTMLButtonElement>(null);
  const trashFilterRef = useRef<HTMLButtonElement>(null);
  const editTriggerRef = useRef<HTMLButtonElement>(null);
  const list = useAdminAssets({ kind, status, search, limit: pageSize, offset });
  const updateState = useUpdateAdminAssetState();
  const deleteMutation = useDeleteAdminAsset();
  const pageIds = list.data?.items.map((item) => item.id) ?? [];
  const selectedItems = list.data?.items.filter((item) => selected.includes(item.id)) ?? [];
  const selectedOnPage = pageIds.filter((id) => selected.includes(id));
  const allSelected = pageIds.length > 0 && selectedOnPage.length === pageIds.length;
  const someSelected = selectedOnPage.length > 0 && !allSelected;
  const pending = updateState.isPending || deleteMutation.isPending;

  function changeView(nextKind: AdminAssetKindFilter, nextStatus: AssetStatus) {
    setKind(nextKind);
    setStatus(nextStatus);
    setOffset(0);
    setSelected([]);
    setBulkAction('');
  }

  function applyBulkAction(returnFocus: HTMLSelectElement | null) {
    if (!bulkAction || selectedItems.length === 0) return;
    const nextStatus: AssetStatus = bulkAction === 'restore' ? 'active' : 'deleted';
    updateState.mutate({
      status: nextStatus,
      items: selectedItems.map((item) => ({ id: item.id, revision: item.revision })),
    }, {
      onSuccess: () => {
        setNotice(`${selectedItems.length} ${selectedItems.length === 1 ? 'item' : 'items'} ${nextStatus === 'active' ? 'restored' : 'moved to Trash'}.`);
        setSelected([]);
        setBulkAction('');
        requestAnimationFrame(() => returnFocus?.focus());
      },
    });
  }

  function bulkControls(id: string, selectRef?: React.RefObject<HTMLSelectElement | null>) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <label className="sr-only" htmlFor={id}>Bulk actions</label>
        <select
          ref={selectRef}
          id={id}
          className="h-11 min-w-40 rounded-none border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9"
          value={bulkAction}
          disabled={pending}
          onChange={(event) => setBulkAction(event.target.value)}
        >
          <option value="">Bulk actions</option>
          <option value={status === 'active' ? 'trash' : 'restore'}>{status === 'active' ? 'Move to Trash' : 'Restore'}</option>
        </select>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-none"
          disabled={!bulkAction || selectedItems.length === 0 || pending}
          onClick={() => applyBulkAction(selectRef?.current ?? null)}
        >
          Apply
        </Button>
      </div>
    );
  }

  return (
    <AdminWorkspace
      title="Media Library"
      description="Manage the images and files available to this Site."
      help="Images can be displayed in Site content. Other supported files download safely. Trash is reversible until an item is permanently deleted."
      screenOptions={
        <label className="grid gap-1 text-xs font-semibold text-slate-700">
          Items per page
          <select
            className="h-11 rounded-none border border-[var(--border-strong)] bg-white px-2 text-sm sm:h-9"
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setOffset(0);
              setSelected([]);
            }}
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </label>
      }
      searchControls={
        <AdminListSearch
          label="Media"
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => {
            setSearch(searchInput.trim());
            setOffset(0);
            setSelected([]);
          }}
        />
      }
      filterControls={
        <AdminListFilters label="Media status">
          {(['all', 'image', 'file'] as const).map((value) => (
            <button
              key={value}
              ref={value === 'all' ? allFilterRef : undefined}
              type="button"
              className={kind === value && status === 'active' ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--teal-700)] hover:underline'}
              onClick={() => changeView(value, 'active')}
            >
              {value === 'all' ? 'All' : value === 'image' ? 'Images' : 'Files'}
            </button>
          ))}
          <button
            ref={trashFilterRef}
            type="button"
            className={status === 'deleted' ? 'font-semibold text-[var(--text-primary)]' : 'text-red-700 hover:underline'}
            onClick={() => changeView('all', 'deleted')}
          >
            Trash
          </button>
        </AdminListFilters>
      }
      listControls={
        <AdminListToolbar
          actions={bulkControls('media-bulk-action-top', bulkSelectRef)}
          label="Media"
          total={list.data?.page.total}
        />
      }
      action={
        <Button
          ref={uploadButtonRef}
          type="button"
          size="sm"
          variant="outline"
          className="rounded-none border-[var(--teal-600)] text-[var(--teal-700)]"
          onClick={() => setUploadOpen(true)}
        >
          <Upload aria-hidden="true" className="mr-1.5 size-4" />Add New
        </Button>
      }
    >
      {notice && <Notice message={notice} onDismiss={() => setNotice('')} />}
      {(updateState.error || deleteMutation.error) && (
        <p className="mb-2 border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
          {assetErrorMessage(updateState.error ?? deleteMutation.error)}
        </p>
      )}
      {list.isLoading && <p className="py-6 text-center text-sm text-[var(--text-secondary)]">Loading Media Library…</p>}
      {list.error && <ErrorState title="Media Library unavailable" onRetry={() => list.refetch()} />}
      {list.data?.items.length === 0 && (
        <AdminListEmpty
          title={status === 'deleted' ? 'Trash is empty' : 'No media found'}
          description={status === 'deleted' ? 'Items moved to Trash appear here.' : 'Upload an image or file to make it available to this Site.'}
          action={status === 'active' && !search ? { label: 'Add New', onClick: () => setUploadOpen(true) } : undefined}
        />
      )}
      {list.data && list.data.items.length > 0 && (
        <AdminListTable className="min-w-[760px]">
            <caption className="sr-only">Media Library items</caption>
            <AdminListTableHead>
              <tr>
                <th className="h-10 w-10 px-3" scope="col">
                  <label className="grid h-10 place-items-center">
                    <span className="sr-only">Select all items on this page</span>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={(node) => { if (node) node.indeterminate = someSelected; }}
                      onChange={(event) => setSelected((current) => event.target.checked ? [...new Set([...current, ...pageIds])] : current.filter((id) => !pageIds.includes(id)))}
                    />
                  </label>
                </th>
                <th className="h-10 w-[42%] px-3" scope="col">File</th>
                <th className="h-10 w-[18%] px-3" scope="col">Type</th>
                <th className="h-10 w-[14%] px-3" scope="col">Size</th>
                <th className="h-10 w-[18%] px-3" scope="col">Uploaded</th>
              </tr>
            </AdminListTableHead>
            <tbody>
              {list.data.items.map((asset) => (
                <AdminListTableRow key={asset.id}>
                  <td className="px-3 py-2 align-top">
                    <label className="grid min-h-10 place-items-center">
                      <span className="sr-only">Select {asset.file_name}</span>
                      <input
                        type="checkbox"
                        checked={selected.includes(asset.id)}
                        onChange={(event) => setSelected((current) => event.target.checked ? [...current, asset.id] : current.filter((id) => id !== asset.id))}
                      />
                    </label>
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="flex min-w-0 gap-2.5">
                      <AssetPreview asset={asset} />
                      <div className="min-w-0">
                        <button
                          ref={editAsset?.id === asset.id ? editTriggerRef : undefined}
                          type="button"
                          className="max-w-full truncate text-left font-semibold text-[var(--teal-700)] hover:underline"
                          onClick={(event) => {
                            editTriggerRef.current = event.currentTarget;
                            setEditAsset(asset);
                          }}
                        >
                          {asset.file_name}
                        </button>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          {status === 'active' ? (
                            <>
                              <button
                                type="button"
                                className="text-[var(--teal-700)] hover:underline"
                                onClick={(event) => {
                                  editTriggerRef.current = event.currentTarget;
                                  setEditAsset(asset);
                                }}
                              >
                                Edit
                              </button>
                              <a href={asset.content_url} target="_blank" rel="noreferrer" className="text-[var(--teal-700)] hover:underline">View</a>
                              <button
                                type="button"
                                className="text-red-700 hover:underline"
                                onClick={() => updateState.mutate({ status: 'deleted', items: [{ id: asset.id, revision: asset.revision }] }, {
                                  onSuccess: () => {
                                    setNotice('Item moved to Trash.');
                                    requestAnimationFrame(() => trashFilterRef.current?.focus());
                                  },
                                })}
                              >
                                Trash
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="text-[var(--teal-700)] hover:underline"
                                onClick={() => updateState.mutate({ status: 'active', items: [{ id: asset.id, revision: asset.revision }] }, {
                                  onSuccess: () => {
                                    setNotice('Item restored.');
                                    requestAnimationFrame(() => allFilterRef.current?.focus());
                                  },
                                })}
                              >
                                Restore
                              </button>
                              <button
                                type="button"
                                className="text-red-700 hover:underline"
                                onClick={() => setDeleteAsset(asset)}
                              >
                                Delete permanently
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 align-top">{assetTypeLabel(asset.mime_type)}</td>
                  <td className="px-3 py-2 align-top tabular-nums">{formatBytes(asset.size_bytes)}</td>
                  <td className="px-3 py-2 align-top">{formatDate(asset.created_at)}</td>
                </AdminListTableRow>
              ))}
            </tbody>
        </AdminListTable>
      )}
      {list.data && (
        <AdminListBottomControls actions={list.data.items.length > 0 ? bulkControls('media-bulk-action-bottom', bottomBulkSelectRef) : undefined}>
          <AdminListPagination embedded label="Media" limit={pageSize} offset={offset} total={list.data.page.total} onOffsetChange={(value) => { setOffset(value); setSelected([]); }} />
        </AdminListBottomControls>
      )}

      <UploadDialog
        open={uploadOpen}
        triggerRef={uploadButtonRef}
        onClose={() => setUploadOpen(false)}
        onUploaded={(asset) => {
          setUploadOpen(false);
          setNotice(`“${asset.file_name}” uploaded.`);
        }}
      />
      <EditDialog asset={editAsset} triggerRef={editTriggerRef} onClose={() => setEditAsset(undefined)} onUpdated={(asset) => { setEditAsset(undefined); setNotice(`“${asset.file_name}” updated.`); }} />
      <DeleteDialog
        asset={deleteAsset}
        returnFocusRef={trashFilterRef}
        onClose={() => setDeleteAsset(undefined)}
        onDelete={() => {
          if (!deleteAsset) return;
          deleteMutation.mutate({ assetId: deleteAsset.id, revision: deleteAsset.revision }, {
            onSuccess: () => {
              setDeleteAsset(undefined);
              setNotice('Item permanently deleted.');
            },
          });
        }}
        pending={deleteMutation.isPending}
      />
    </AdminWorkspace>
  );
}

function UploadDialog({ open, triggerRef, onClose, onUploaded }: { open: boolean; triggerRef: React.RefObject<HTMLButtonElement | null>; onClose: () => void; onUploaded: (asset: AdminAsset) => void }) {
  const upload = useUploadAdminAsset();
  const [file, setFile] = useState<File>();
  const [altText, setAltText] = useState('');
  const isImage = file?.type.startsWith('image/') ?? false;

  function close() {
    if (upload.isPending) return;
    setFile(undefined);
    setAltText('');
    upload.reset();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent closeDisabled={upload.isPending} onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }}>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!file) return;
          upload.mutate({ file, altText }, {
            onSuccess: (asset) => {
              setFile(undefined);
              setAltText('');
              onUploaded(asset);
            },
          });
        }}>
          <DialogHeader>
            <DialogTitle>Upload media or file</DialogTitle>
            <DialogDescription>Choose one supported file up to 10 MB.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-4">
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              File
              <Input type="file" accept={allowedFileTypes} required disabled={upload.isPending} onChange={(event) => { setFile(event.target.files?.[0]); setAltText(''); upload.reset(); }} />
            </label>
            {isImage && (
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                Alternative text
                <textarea
                  className="min-h-24 w-full rounded-none border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  maxLength={500}
                  value={altText}
                  disabled={upload.isPending}
                  onChange={(event) => setAltText(event.target.value)}
                />
                <span className="text-xs font-normal text-[var(--text-secondary)]">Describe the image for people who cannot see it. Leave empty only for decorative images.</span>
              </label>
            )}
            {upload.error && <p className="border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{assetErrorMessage(upload.error)}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={upload.isPending} onClick={close}>Cancel</Button>
            <Button type="submit" disabled={!file || upload.isPending}>{upload.isPending ? 'Uploading…' : 'Upload'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ asset, triggerRef, onClose, onUpdated }: { asset?: AdminAsset; triggerRef: React.RefObject<HTMLButtonElement | null>; onClose: () => void; onUpdated: (asset: AdminAsset) => void }) {
  const update = useUpdateAdminAsset();
  const [fileName, setFileName] = useState('');
  const [altText, setAltText] = useState('');
  useEffect(() => {
    if (!asset) return;
    setFileName(asset.file_name);
    setAltText(asset.alt_text);
  }, [asset]);
  function close() {
    if (update.isPending) return;
    update.reset();
    onClose();
  }
  return (
    <Dialog open={Boolean(asset)} onOpenChange={(next) => !next && close()}>
      <DialogContent closeDisabled={update.isPending} onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }}>
        <form onSubmit={(event) => { event.preventDefault(); if (asset) update.mutate({ assetId: asset.id, input: { file_name: fileName, alt_text: altText, revision: asset.revision } }, { onSuccess: onUpdated }); }}>
          <DialogHeader><DialogTitle>Edit media details</DialogTitle><DialogDescription>Update the display name and accessibility text.</DialogDescription></DialogHeader>
          <DialogBody className="grid gap-4">
            {asset?.kind === 'image' && <Image unoptimized src={asset.content_url} alt={asset.alt_text || ''} width={640} height={320} className="max-h-48 w-full object-contain" />}
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">File name<Input required maxLength={255} value={fileName} disabled={update.isPending} onChange={(event) => setFileName(event.target.value)} /></label>
            {asset?.kind === 'image' && <label className="grid gap-1.5 text-sm font-semibold text-slate-700">Alternative text<textarea className="min-h-24 rounded-none border border-slate-300 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600" maxLength={500} value={altText} disabled={update.isPending} onChange={(event) => setAltText(event.target.value)} /></label>}
            {update.error && <p className="border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">{assetErrorMessage(update.error)}</p>}
          </DialogBody>
          <DialogFooter><Button type="button" variant="outline" disabled={update.isPending} onClick={close}>Cancel</Button><Button type="submit" disabled={update.isPending || !fileName.trim()}>{update.isPending ? 'Saving…' : 'Save changes'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ asset, returnFocusRef, pending, onClose, onDelete }: { asset?: AdminAsset; returnFocusRef: React.RefObject<HTMLButtonElement | null>; pending: boolean; onClose: () => void; onDelete: () => void }) {
  return (
    <Dialog open={Boolean(asset)} onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent closeDisabled={pending} onCloseAutoFocus={(event) => { event.preventDefault(); returnFocusRef.current?.focus(); }}>
        <DialogHeader><DialogTitle>Delete this file permanently?</DialogTitle><DialogDescription>“{asset?.file_name}” and its stored bytes will be removed. This cannot be undone.</DialogDescription></DialogHeader>
        <DialogBody><p className="text-sm text-red-700">Only items already in Trash can be permanently deleted.</p></DialogBody>
        <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button><Button type="button" variant="destructive" disabled={pending} onClick={onDelete}>{pending ? 'Deleting…' : 'Delete permanently'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssetPreview({ asset }: { asset: AdminAsset }) {
  if (asset.kind === 'image' && asset.status === 'active') {
    return <Image unoptimized src={asset.content_url} alt="" width={40} height={40} className="size-10 shrink-0 border border-[var(--border)] object-cover" />;
  }
  const Icon = asset.kind === 'image' ? ImageIcon : File;
  return <span className="grid size-10 shrink-0 place-items-center border border-[var(--border)] bg-slate-50"><Icon aria-hidden="true" className="size-5 text-slate-500" /></span>;
}

function Notice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return <div className="mb-2 flex items-center justify-between border-l-4 border-emerald-500 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status"><span>{message}</span><button type="button" className="min-h-9 px-2 font-semibold" onClick={onDismiss}>Dismiss</button></div>;
}

function assetTypeLabel(mimeType: string): string {
  const labels: Record<string, string> = { 'image/jpeg': 'JPEG image', 'image/png': 'PNG image', 'image/gif': 'GIF image', 'image/webp': 'WebP image', 'application/pdf': 'PDF document', 'text/plain': 'Text file', 'text/csv': 'CSV file', 'application/zip': 'ZIP archive', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel workbook', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint presentation' };
  return labels[mimeType] ?? 'File';
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
}

function assetErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'unsupported_file') return 'Choose a supported image or document file.';
    if (error.code === 'file_too_large') return 'Choose a file no larger than 10 MB.';
    if (error.code === 'asset_revision_conflict') return 'This item changed. Refresh the list and try again.';
    if (error.status === 403) return 'You no longer have permission to perform this action.';
  }
  return 'The action could not be completed. Try again.';
}
