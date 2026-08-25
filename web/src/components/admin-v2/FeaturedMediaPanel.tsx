'use client';

import {
  type AdminAsset,
  type FeaturedMedia,
  type FeaturedMediaItemInput,
  useAdminPostFeaturedMedia,
  useDeleteAdminPostFeaturedMedia,
  useReplaceAdminPostFeaturedMedia,
} from '@alumnicommons/api-client';
import { Button, Input } from '@alumnicommons/ui';
import { ChevronDown, ChevronUp, ImageIcon, Video } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { AssetPickerDialog } from './AssetPickerDialog';

type DraftItem = FeaturedMediaItemInput & {
  asset: Pick<AdminAsset, 'id' | 'kind' | 'file_name' | 'content_url' | 'alt_text'>;
  poster?: Pick<AdminAsset, 'id' | 'kind' | 'file_name' | 'content_url' | 'alt_text'> | null;
};

type PickerTarget = { kind: 'asset'; mediaKind: 'image' | 'video' } | { kind: 'poster'; index: number };

export function FeaturedMediaPanel({ postId }: { postId?: string }) {
  const query = useAdminPostFeaturedMedia(postId ?? '', { enabled: Boolean(postId) });
  const replace = useReplaceAdminPostFeaturedMedia();
  const remove = useDeleteAdminPostFeaturedMedia();
  const [mode, setMode] = useState<FeaturedMedia['presentation_mode']>('single');
  const [items, setItems] = useState<DraftItem[]>([]);
  const [picker, setPicker] = useState<PickerTarget>();
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!query.data) {
      setMode('single');
      setItems([]);
      return;
    }
    setMode(query.data.presentation_mode);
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

  if (!postId) {
    return <p className="p-3 text-sm text-[var(--text-secondary)]">Save this content as a draft before adding featured media.</p>;
  }
  if (query.isLoading) return <p className="p-3 text-sm text-[var(--text-secondary)]">Loading featured media…</p>;
  if (query.error) return <p className="p-3 text-sm text-red-800" role="alert">Featured media could not be loaded.</p>;

  const pending = replace.isPending || remove.isPending;
  const minimumItems = mode === 'single' ? 1 : 2;
  const canSave = items.length >= minimumItems && (mode !== 'single' || items.length === 1);

  function choose(asset: AdminAsset) {
    if (!picker) return;
    if (picker.kind === 'poster') {
      setItems((current) => current.map((item, index) => index === picker.index
        ? { ...item, poster_asset_id: asset.id, poster: asset }
        : item));
    } else {
      setItems((current) => {
        if (current.some((item) => item.asset_id === asset.id)) return current;
        const next: DraftItem = {
          asset_id: asset.id,
          poster_asset_id: null,
          caption: '',
          focal_point: null,
          asset,
          poster: null,
        };
        return mode === 'single' ? [next] : [...current, next].slice(0, 50);
      });
    }
    setPicker(undefined);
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
      <label className="grid gap-1 text-sm font-semibold" htmlFor="featured-media-mode">
        Presentation
        <select
          id="featured-media-mode"
          className="h-9 border border-[var(--border-strong)] bg-white px-2 font-normal"
          value={mode}
          disabled={pending}
          onChange={(event) => {
            const next = event.target.value as FeaturedMedia['presentation_mode'];
            setMode(next);
            if (next === 'single') setItems((current) => current.slice(0, 1));
          }}
        >
          <option value="single">Single image or video</option>
          <option value="gallery">Gallery</option>
          <option value="slideshow">Slideshow</option>
        </select>
      </label>

      {items.length > 0 && (
        <ol className="space-y-2">
          {items.map((item, index) => (
            <li key={item.asset_id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 border border-[var(--border)] bg-slate-50 p-2">
              <div className="relative grid aspect-square place-items-center overflow-hidden bg-slate-900 text-white">
                {item.asset.kind === 'image'
                  ? <Image unoptimized fill sizes="64px" className="object-cover" src={item.asset.content_url} alt={item.asset.alt_text || ''} />
                  : <Video className="size-7" aria-hidden="true" />}
              </div>
              <div className="min-w-0 space-y-2">
                <Input
                  aria-label={`Caption for featured media item ${index + 1}`}
                  placeholder="Caption (optional)"
                  maxLength={1000}
                  value={item.caption}
                  disabled={pending}
                  onChange={(event) => setItems((current) => current.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, caption: event.target.value } : candidate))}
                />
                <div className="flex flex-wrap gap-1">
                  {item.asset.kind === 'video' && (
                    <Button ref={triggerRef} type="button" size="sm" variant="outline" disabled={pending} onClick={() => setPicker({ kind: 'poster', index })}>
                      {item.poster ? 'Change poster' : 'Add poster'}
                    </Button>
                  )}
                  {mode !== 'single' && <Button type="button" size="icon" variant="outline" aria-label="Move media up" disabled={pending || index === 0} onClick={() => move(index, -1)}><ChevronUp size={16} /></Button>}
                  {mode !== 'single' && <Button type="button" size="icon" variant="outline" aria-label="Move media down" disabled={pending || index === items.length - 1} onClick={() => move(index, 1)}><ChevronDown size={16} /></Button>}
                  <Button type="button" size="sm" variant="ghost" className="text-red-700" disabled={pending} onClick={() => setItems((current) => current.filter((_, candidateIndex) => candidateIndex !== index))}>Remove</Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap gap-2">
        <Button ref={triggerRef} type="button" size="sm" variant="outline" disabled={pending || (mode === 'single' && items.length === 1)} onClick={() => setPicker({ kind: 'asset', mediaKind: 'image' })}><ImageIcon size={16} /> Add image</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || (mode === 'single' && items.length === 1)} onClick={() => setPicker({ kind: 'asset', mediaKind: 'video' })}><Video size={16} /> Add video</Button>
      </div>

      {mode !== 'single' && items.length < 2 && <p className="text-xs text-amber-800">Add at least two items for a {mode}.</p>}
      {(replace.error || remove.error) && <p className="text-sm text-red-800" role="alert">Featured media could not be saved. Refresh and try again.</p>}

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border)] pt-3">
        {query.data && <Button type="button" size="sm" variant="ghost" className="text-red-700" disabled={pending} onClick={() => remove.mutate({ postId, revision: query.data!.revision })}>Remove featured media</Button>}
        <Button
          type="button"
          size="sm"
          disabled={pending || !canSave}
          onClick={() => replace.mutate({
            postId,
            input: {
              revision: query.data?.revision ?? null,
              presentation_mode: mode,
              items: items.map((item) => ({
                asset_id: item.asset_id,
                poster_asset_id: item.poster_asset_id,
                caption: item.caption,
                focal_point: item.focal_point,
              })),
            },
          })}
        >
          {replace.isPending ? 'Saving…' : 'Save featured media'}
        </Button>
      </div>

      <AssetPickerDialog
        open={Boolean(picker)}
        triggerRef={triggerRef}
        kind={picker?.kind === 'asset' ? picker.mediaKind : 'image'}
        selectedID={picker?.kind === 'poster' ? items[picker.index]?.poster_asset_id : undefined}
        title={picker?.kind === 'poster' ? 'Choose video poster' : `Choose featured ${picker?.kind === 'asset' ? picker.mediaKind : 'media'}`}
        description="Choose an active asset from this Site Media Library or upload a new one."
        selectLabel="Use this media"
        onClose={() => setPicker(undefined)}
        onSelect={choose}
      />
    </div>
  );
}
