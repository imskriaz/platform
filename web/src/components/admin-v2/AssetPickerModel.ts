export type AssetPickerTab = 'upload' | 'library';
export type AssetPickerKind = 'image' | 'video' | 'media';

export function assetPickerPreview() {
  let current: { data: Blob; url: string } | undefined;
  return (data?: Blob) => {
    if (data === current?.data) return current?.url;
    if (current) URL.revokeObjectURL(current.url);
    current = undefined;
    if (data?.type.startsWith('image/')) current = { data, url: URL.createObjectURL(data) };
    return current?.url;
  };
}

export type AssetPickerRestrictions = Readonly<{
  acceptedExtensions: readonly string[];
  acceptedMimeTypes: readonly string[];
  editableMimeTypes: readonly string[];
  maxFileSize: number;
  pageSize: number;
  maxSearchLength: number;
}>;

export type AssetPickerFile = Readonly<{
  name: string;
  size: number;
  type: string;
}>;

export type AssetPickerItem = Readonly<{
  id: string;
}>;

export type AssetPickerErrorContext = 'library' | 'upload';

export const ASSET_PICKER_TABS = [
  { id: 'upload', label: 'Upload files' },
  { id: 'library', label: 'Media Library' },
] as const satisfies ReadonlyArray<Readonly<{ id: AssetPickerTab; label: string }>>;

export const DEFAULT_ASSET_PICKER_RESTRICTIONS: AssetPickerRestrictions = Object.freeze({
  acceptedExtensions: Object.freeze(['.jpg', '.jpeg', '.png', '.webp']),
  acceptedMimeTypes: Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
  ]),
  editableMimeTypes: Object.freeze(['image/jpeg', 'image/png', 'image/webp']),
  maxFileSize: 10 * 1024 * 1024,
  pageSize: 50,
  maxSearchLength: 120,
});

export function assetPickerAccept(
  restrictions: AssetPickerRestrictions = DEFAULT_ASSET_PICKER_RESTRICTIONS,
): string {
  return [...restrictions.acceptedExtensions, ...restrictions.acceptedMimeTypes].join(',');
}

export function validateAssetPickerFile(
  file: AssetPickerFile,
  restrictions: AssetPickerRestrictions = DEFAULT_ASSET_PICKER_RESTRICTIONS,
): string | null {
  const extension = fileExtension(file.name);
  const type = file.type.toLowerCase().trim();
  const supportedExtension = restrictions.acceptedExtensions.includes(extension);
  const supportedType = type === '' || restrictions.acceptedMimeTypes.includes(type);

  if (!supportedExtension || !supportedType) {
    return 'Choose a JPEG, PNG, or WebP image.';
  }
  if (!Number.isSafeInteger(file.size) || file.size <= 0) {
    return 'Choose an image that is not empty.';
  }
  if (file.size > restrictions.maxFileSize) {
    return `Choose an image no larger than ${formatMegabytes(restrictions.maxFileSize)}.`;
  }
  return null;
}

export function assetPickerCanEdit(
  file: Pick<AssetPickerFile, 'type'>,
  restrictions: AssetPickerRestrictions = DEFAULT_ASSET_PICKER_RESTRICTIONS,
): boolean {
  return restrictions.editableMimeTypes.includes(file.type.toLowerCase().trim());
}

export function normalizeAssetPickerSearch(
  value: string,
  restrictions: AssetPickerRestrictions = DEFAULT_ASSET_PICKER_RESTRICTIONS,
): string {
  const normalized = value.trim();
  return Array.from(normalized).slice(0, restrictions.maxSearchLength).join('');
}

export function assetPickerQuery(
  searchInput: string,
  offset: number,
  kind: 'image' | 'video' = 'image',
  restrictions: AssetPickerRestrictions = DEFAULT_ASSET_PICKER_RESTRICTIONS,
): Readonly<{
  kind: 'image' | 'video';
  status: 'active';
  search?: string;
  limit: number;
  offset: number;
}> {
  const search = normalizeAssetPickerSearch(searchInput, restrictions);
  return {
    kind,
    status: 'active',
    ...(search ? { search } : {}),
    limit: restrictions.pageSize,
    offset: normalizeOffset(offset, restrictions.pageSize),
  };
}

export function selectedAssetPickerItem<T extends AssetPickerItem>(
  items: readonly T[],
  selectedID: string | null | undefined,
): T | undefined {
  if (!selectedID) return undefined;
  return items.find((item) => item.id === selectedID);
}

export function assetPickerPage(
  offset: number,
  total: number,
  limit = DEFAULT_ASSET_PICKER_RESTRICTIONS.pageSize,
): Readonly<{
  first: number;
  last: number;
  previousOffset: number | null;
  nextOffset: number | null;
}> {
  const safeLimit = Number.isSafeInteger(limit) && limit > 0 ? limit : 1;
  const safeTotal = Number.isSafeInteger(total) && total > 0 ? total : 0;
  const maximumOffset = safeTotal === 0
    ? 0
    : Math.floor((safeTotal - 1) / safeLimit) * safeLimit;
  const safeOffset = Math.min(normalizeOffset(offset, safeLimit), maximumOffset);

  return {
    first: safeTotal === 0 ? 0 : safeOffset + 1,
    last: Math.min(safeOffset + safeLimit, safeTotal),
    previousOffset: safeOffset === 0 ? null : Math.max(0, safeOffset - safeLimit),
    nextOffset: safeOffset + safeLimit >= safeTotal ? null : safeOffset + safeLimit,
  };
}

export function assetPickerErrorMessage(
  error: unknown,
  context: AssetPickerErrorContext,
  kind: AssetPickerKind = 'image',
): string {
  const details = apiErrorDetails(error);

  if (details.status === 403) {
    return 'Your access changed. Close this window and try again.';
  }
  if (context === 'upload') {
    if (details.status === 413 || details.code === 'file_too_large') {
      if (kind === 'media') return 'Choose an image or video no larger than 32 MB.';
      return kind === 'video' ? 'Choose a video no larger than 32 MB.' : `Choose an image no larger than ${formatMegabytes(DEFAULT_ASSET_PICKER_RESTRICTIONS.maxFileSize)}.`;
    }
    if (details.code === 'unsupported_file') {
      if (kind === 'media') return 'Choose a JPEG, PNG, WebP, MP4, or WebM file.';
      return kind === 'video' ? 'Choose an MP4 or WebM video.' : 'Choose a JPEG, PNG, or WebP image.';
    }
    return `The ${kind === 'media' ? 'media item' : kind} could not be uploaded. Try again.`;
  }
  if (kind === 'media') return 'The Media Library could not be loaded. Try again.';
  return kind === 'video'
    ? 'The video library could not be loaded. Try again.'
    : 'The Media Library could not be loaded. Try again.';
}

function fileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.');
  return lastDot < 0 ? '' : fileName.slice(lastDot).toLowerCase();
}

function formatMegabytes(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  return `${Number.isInteger(megabytes) ? megabytes : megabytes.toFixed(1)} MB`;
}

function normalizeOffset(offset: number, limit: number): number {
  if (!Number.isSafeInteger(offset) || offset <= 0) return 0;
  return Math.floor(offset / limit) * limit;
}

function apiErrorDetails(error: unknown): { status?: number; code?: string } {
  if (!error || typeof error !== 'object') return {};
  const candidate = error as { status?: unknown; code?: unknown };
  return {
    status: typeof candidate.status === 'number' ? candidate.status : undefined,
    code: typeof candidate.code === 'string' ? candidate.code : undefined,
  };
}
