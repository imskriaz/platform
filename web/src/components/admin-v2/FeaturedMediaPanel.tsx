'use client';

import {
  type AdminAsset,
  type FeaturedMedia,
  type FeaturedMediaItemInput,
  useAdminPostFeaturedMedia,
  useDeleteAdminPostFeaturedMedia,
  useReplaceAdminPostFeaturedMedia,
} from '@platform/api-client';
import { Button, Input } from '@platform/ui';
import { ChevronDown, ChevronUp, Images, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AssetPickerDialog } from './AssetPickerDialog';
import { useAdminTranslations } from './adminLocalization';

type DraftItem = FeaturedMediaItemInput & {
  asset: Pick<AdminAsset, 'id' | 'kind' | 'file_name' | 'content_url' | 'alt_text'>;
  poster?: Pick<AdminAsset, 'id' | 'kind' | 'file_name' | 'content_url' | 'alt_text'> | null;
};

type PickerTarget = { kind: 'asset' } | { kind: 'poster'; index: number };

export function FeaturedMediaPanel({ postId, onCreateDraft }: { postId?: string; onCreateDraft?: () => Promise<string> }) {
  // Save this content as a draft before adding featured media.
  const __ = useAdminTranslations();
  const [createdPostId, setCreatedPostId] = useState<string>();
  const resolvedPostId = postId ?? createdPostId;
  const query = useAdminPostFeaturedMedia(resolvedPostId ?? '', { enabled: Boolean(resolvedPostId) });
  const replace = useReplaceAdminPostFeaturedMedia();
  const remove = useDeleteAdminPostFeaturedMedia();
  const [items, setItems] = useState<DraftItem[]>([]);
  const [picker, setPicker] = useState<PickerTarget>();
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [createError, setCreateError] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!query.data) {
      setItems([]);
      return;
    }
    setItems(query.data.items.map((item) => ({
      asset_id: item.asset.id,
      poster_asset_id: item.poster?.id ?? null,
      caption: item.caption,
      focal_point: item.focal_point,
      asset: {
        id: item.asset.id,
        kind: item.asset.kind,
        file_name: item.asset.id,
        content_url: item.asset.content_url,
        alt_text: item.asset.alt_text,
      },
      poster: item.poster ? {
        id: item.poster.id,
        kind: item.poster.kind,
        file_name: item.poster.id,
        content_url: item.poster.content_url,
        alt_text: item.poster.alt_text,
      } : null,
    })));
  }, [query.data]);

  useEffect(() => {
    if (!postId) return;
    try {
      const key = `platform.openFeaturedMedia.${postId}`;
      if (window.sessionStorage.getItem(key) !== '1') return;
      window.sessionStorage.removeItem(key);
      setPicker({ kind: 'asset' });
    } catch {
      // The picker remains available through its visible button.
    }
  }, [postId]);

  if (resolvedPostId && query.isLoading) return <p className="p-3 text-sm text-[var(--text-secondary)]">{__('Loading featured media…')}</p>;
  if (query.error) return <p className="p-3 text-sm text-[var(--danger)]" role="alert">{__('Featured media could not be loaded.')}</p>;

  const pending = creatingDraft || replace.isPending || remove.isPending;
  const presentationMode: FeaturedMedia['presentation_mode'] = items.length > 1 ? 'slideshow' : 'single';

  function appendAsset(asset: AdminAsset) {
    setItems((current) => {
      if (current.some((item) => item.asset_id === asset.id)) return current;
      return [...current, {
        asset_id: asset.id,
        poster_asset_id: null,
        caption: '',
        focal_point: null,
        asset,
        poster: null,
      }].slice(0, 50);
    });
  }

  function choose(asset: AdminAsset) {
    if (!picker) return;
    if (picker.kind === 'poster') {
      setItems((current) => current.map((item, index) => index === picker.index
        ? { ...item, poster_asset_id: asset.id, poster: asset }
        : item));
    } else {
      appendAsset(asset);
    }
    setPicker(undefined);
  }

  async function openAssetPicker() {
    setCreateError(false);
    if (resolvedPostId) {
      setPicker({ kind: 'asset' });
      return;
    }
    if (!onCreateDraft) return;
    setCreatingDraft(true);
    try {
      const id = await onCreateDraft();
      setCreatedPostId(id);
      setPicker({ kind: 'asset' });
    } catch {
      setCreateError(true);
    } finally {
      setCreatingDraft(false);
    }
  }

  function move(index: number, direction: -1 | 1) {
    setItems((current) => {
      const destination = index + direction;
      if (destination < 0 || destination >= current.length) return current;
      const next = [...current];
      [next[index], next[destination]] = [next[destination]!, next[index]!];
      return next;
    });
  }

  return (
    <div className="space-y-3 p-3">
      {items.length > 0 && (
        <ol className="space-y-2">
          {items.map((item, index) => (
            <li key={item.asset_id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface-2)] p-2">
              <div className="relative grid aspect-square place-items-center overflow-hidden rounded-[var(--site-control-radius)] bg-[var(--admin-theme-surface-navigation)] text-[var(--admin-theme-text-inverse)]">
                {item.asset.kind === 'image'
                  ? <img sizes="64px" className="absolute inset-0 size-full object-cover" src={item.asset.content_url} alt={item.asset.alt_text || ''} />
                  : <Video className="size-7" aria-hidden="true" />}
              </div>
              <div className="min-w-0 space-y-2">
                <Input
                  aria-label={`${__('Caption for featured media item')} ${index + 1}`}
                  placeholder={__('Caption (optional)')}
                  maxLength={1000}
                  value={item.caption}
                  disabled={pending}
                  onChange={(event) => setItems((current) => current.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, caption: event.target.value } : candidate))}
                />
                <div className="flex flex-wrap gap-1">
                  {item.asset.kind === 'video' && (
                    <Button ref={triggerRef} type="button" size="sm" variant="outline" disabled={pending} onClick={() => setPicker({ kind: 'poster', index })}>
                      {__(item.poster ? 'Change poster' : 'Add poster')}
                    </Button>
                  )}
                  {items.length > 1 && <Button type="button" size="icon" variant="outline" aria-label={__('Move media up')} disabled={pending || index === 0} onClick={() => move(index, -1)}><ChevronUp size={16} /></Button>}
                  {items.length > 1 && <Button type="button" size="icon" variant="outline" aria-label={__('Move media down')} disabled={pending || index === items.length - 1} onClick={() => move(index, 1)}><ChevronDown size={16} /></Button>}
                  <Button type="button" size="sm" variant="ghost" className="text-[var(--danger)]" disabled={pending} onClick={() => setItems((current) => current.filter((_, candidateIndex) => candidateIndex !== index))}>{__('Remove')}</Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        className="h-10 w-full"
        disabled={pending}
        onClick={() => void openAssetPicker()}
      >
        <Images size={17} aria-hidden="true" />
        {__(creatingDraft ? 'Saving draft…' : items.length > 0 ? 'Add media' : 'Choose featured media')}
      </Button>

      {(createError || replace.error || remove.error) && <p className="text-sm text-[var(--danger)]" role="alert">{__('Featured media could not be saved. Refresh and try again.')}</p>}

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-3">
        {query.data && resolvedPostId && <Button type="button" size="sm" variant="ghost" className="text-[var(--danger)]" disabled={pending} onClick={() => remove.mutate({ postId: resolvedPostId, revision: query.data!.revision })}>{__('Remove featured media')}</Button>}
        <Button
          type="button"
          size="sm"
          disabled={pending || items.length === 0 || !resolvedPostId}
          onClick={() => resolvedPostId && replace.mutate({
            postId: resolvedPostId,
            input: {
              revision: query.data?.revision ?? null,
              presentation_mode: presentationMode,
              items: items.map((item) => ({
                asset_id: item.asset_id,
                poster_asset_id: item.poster_asset_id,
                caption: item.caption,
                focal_point: item.focal_point,
              })),
            },
          })}
        >
          {__(replace.isPending ? 'Saving…' : 'Save featured media')}
        </Button>
      </div>

      <AssetPickerDialog
        open={Boolean(picker)}
        triggerRef={triggerRef}
        kind={picker?.kind === 'asset' ? 'media' : 'image'}
        selectedID={picker?.kind === 'poster' ? items[picker.index]?.poster_asset_id : undefined}
        title={__(picker?.kind === 'poster' ? 'Choose video poster' : 'Featured media')}
        description={__(picker?.kind === 'poster' ? 'Upload a poster image or choose one from the Media Library.' : 'Upload an image or video, or choose one from the Media Library.')}
        selectLabel={__(picker?.kind === 'poster' ? 'Use as poster' : 'Add media')}
        onClose={() => setPicker(undefined)}
        onSelect={choose}
      />
    </div>
  );
}
