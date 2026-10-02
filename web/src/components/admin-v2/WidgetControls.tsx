'use client';
import { useState } from 'react';
import { useAdminPosts, useAdminPostTypes, usePublicPostBlocks, type BlockTypeDefinition, type SiteWidgetPlacement } from '@platform/api-client';
import { MAX_SITE_WIDGET_PLACEMENTS, CORE_WIDGET_DEFINITIONS } from '@platform/extensions';
import { Button, Card, CardContent, CardHeader, CardTitle, ErrorState, Input, LoadingState } from '@platform/ui';
import { useAdminLocale, useAdminTranslations } from './adminLocalization';
import { useOwnerCatalogs } from '@/extensions/owner-localization';

export function WidgetControls({ areaID, placements, definitions, onChange }: {
  areaID: string; placements: readonly SiteWidgetPlacement[]; definitions: readonly BlockTypeDefinition[];
  onChange: (items: SiteWidgetPlacement[]) => void;
}) {
  const __ = useAdminTranslations();
  const locale = useAdminLocale();
  const translators = useOwnerCatalogs(locale, definitions.flatMap((type) => type.presentation ? [type.presentation.text_domain] : []));
  const [selected, setSelected] = useState<string | null>(null);
  const widgets = [...CORE_WIDGET_DEFINITIONS.map(({ key, label }) => ({ key, label, blockKey: null as string | null })),
    ...definitions.flatMap((type) => type.presentation?.widgets.map(({ key, label }) => ({ key,
      label: translators.get(type.presentation!.text_domain)?.(label) ?? label, blockKey: type.key })) ?? [])];
  const area = placements.filter((item) => item.sidebar_id === areaID).sort((left, right) => left.position - right.position);
  const replace = (item: SiteWidgetPlacement) => onChange(placements.map((saved) => saved.placement_id === item.placement_id ? item : saved));
  const move = (item: SiteWidgetPlacement, direction: number) => {
    const target = area[area.indexOf(item) + direction];
    if (!target) return;
    onChange(placements.map((saved) => saved.placement_id === item.placement_id ? { ...saved, position: target.position }
      : saved.placement_id === target.placement_id ? { ...saved, position: item.position } : saved));
  };
  return <div className="theme-grid">
    {area.length === 0 && <p role="status">{__('No Widgets are configured for this area.')}</p>}
    {area.map((item, index) => {
      const widget = widgets.find(({ key }) => key === item.widget_key);
      return <Card key={item.placement_id}>
        <CardHeader><CardTitle>{widget?.label ?? __('Unavailable Widget')}</CardTitle></CardHeader>
        <CardContent className="theme-grid">
          <div className="theme-row">
            <label><input type="checkbox" checked={item.visible} onChange={(event) => replace({ ...item, visible: event.target.checked })} /> {__('Visible')}</label>
            <Button type="button" size="sm" variant="outline" aria-expanded={selected === item.placement_id} onClick={() => setSelected(selected === item.placement_id ? null : item.placement_id)}>{__('Edit')}</Button>
          </div>
          {selected === item.placement_id && <>
            {!widget && <p role="status">{__('Restore the Plugin or remove this Widget.')}</p>}
            {widget?.blockKey && <WidgetSourcePicker key={item.placement_id} placement={item} blockKey={widget.blockKey} onChange={replace} />}
            <div className="theme-row">
              <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => move(item, -1)}>{__('Move up')}</Button>
              <Button type="button" size="sm" variant="outline" disabled={index === area.length - 1} onClick={() => move(item, 1)}>{__('Move down')}</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => onChange(placements.filter((saved) => saved.placement_id !== item.placement_id))}>{__('Remove Widget')}</Button>
            </div>
          </>}
        </CardContent>
      </Card>;
    })}
    <label className="theme-grid">{__('Add Widget')}
      <select className="theme-card" value="" disabled={placements.length >= MAX_SITE_WIDGET_PLACEMENTS} onChange={(event) => {
        const widget = widgets.find(({ key }) => key === event.target.value);
        if (!widget || placements.length >= MAX_SITE_WIDGET_PLACEMENTS) return;
        const placement_id = crypto.randomUUID();
        onChange([...placements, { placement_id, widget_key: widget.key, sidebar_id: areaID,
          position: area.length ? Math.max(...area.map(({ position }) => position)) + 1 : 0, visible: !widget.blockKey, source_post_id: null, source_client_id: null }]);
        setSelected(placement_id);
      }}><option value="">{__('Choose a Widget')}</option>{widgets.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}</select>
    </label>
    {placements.length >= MAX_SITE_WIDGET_PLACEMENTS && <p role="status">{__('Remove a Widget before adding another.')}</p>}
  </div>;
}

function WidgetSourcePicker({ placement, blockKey, onChange }: {
  placement: SiteWidgetPlacement; blockKey: string; onChange: (placement: SiteWidgetPlacement) => void;
}) {
  const __ = useAdminTranslations();
  const types = useAdminPostTypes({ retry: false });
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [source, setSource] = useState(placement.source_post_id ?? '');
  const selectedType = type || types.data?.items.find((candidate) => candidate.public)?.key || '';
  const posts = useAdminPosts({ post_type: selectedType, status: 'published', search, limit: 20, offset }, { enabled: Boolean(selectedType), retry: false });
  const blocks = usePublicPostBlocks(source, { enabled: Boolean(source), retry: false });
  const choices = blocks.data?.blocks.filter((block) => block.block_type === blockKey) ?? [];
  return <div className="theme-grid">
    {types.isLoading ? <LoadingState message={__('Loading…')} /> : types.error ? <ErrorState title={__('Content unavailable')} onRetry={() => { void types.refetch(); }} /> :
      <label className="theme-grid">{__('Content type')}<select className="theme-card" value={selectedType} onChange={(event) => { setType(event.target.value); setOffset(0); }}>
        {types.data?.items.filter((candidate) => candidate.public).map((candidate) => <option key={candidate.key} value={candidate.key}>{__(candidate.labels.name)}</option>)}
      </select></label>}
    <label className="theme-grid">{__('Search published content')}<Input value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /></label>
    {posts.isLoading ? <LoadingState message={__('Loading…')} /> : posts.error ? <ErrorState title={__('Content unavailable')} onRetry={() => { void posts.refetch(); }} /> : <>
      <label className="theme-grid">{__('Content source')}<select className="theme-card" value={source} onChange={(event) => setSource(event.target.value)}>
        <option value="">{__('Choose published content')}</option>
        {source && !posts.data?.items.some(({ id }) => id === source) && <option value={source}>{__('Selected content')}</option>}
        {posts.data?.items.map((post) => <option key={post.id} value={post.id}>{post.title || __('Untitled')}</option>)}
      </select></label>
      <div className="theme-row"><Button type="button" size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>{__('Previous')}</Button>
        <Button type="button" size="sm" variant="outline" disabled={!posts.data || offset + posts.data.items.length >= posts.data.page.total} onClick={() => setOffset(offset + 20)}>{__('Next')}</Button></div>
    </>}
    {source && (blocks.isLoading ? <LoadingState message={__('Loading…')} /> : blocks.error ? <ErrorState title={__('Content source unavailable')} onRetry={() => { void blocks.refetch(); }} /> :
      <label className="theme-grid">{__('Source block')}<select className="theme-card" value={source === placement.source_post_id ? placement.source_client_id ?? '' : ''} onChange={(event) => {
        if (!choices.some(({ client_id }) => client_id === event.target.value)) return;
        onChange({ ...placement, source_post_id: source, source_client_id: event.target.value, visible: true });
      }}><option value="">{choices.length ? __('Choose a block') : __('No matching blocks in this content.')}</option>
        {choices.map((block, index) => <option key={block.client_id} value={block.client_id}>{__('Block {number}', { number: index + 1 })}</option>)}
      </select></label>)}
  </div>;
}
