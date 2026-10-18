'use client';

import {
  ApiError,
  type PutSitePostTypeInput,
  type SitePostTypeConfiguration,
  usePutSitePostType,
  useResetSitePostType,
  useSitePostTypes,
} from '@platform/api-client';
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, ErrorState, Input } from '@platform/ui';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminEditor, type AdminEditorPanelSpec } from './AdminEditor';
import { AdminPageHeader } from './AdminPageHeader';
import { AdminScreenMeta } from './AdminScreenMeta';
import { PostFieldSchemaEditor, type PostFieldEditingState } from './PostFieldSchemaEditor';
import { useUnsavedChanges } from './useUnsavedChanges';

const builtInFields = [
  ['title', 'Title'], ['editor', 'Content'], ['excerpt', 'Excerpt'], ['thumbnail', 'Featured image'],
  ['author', 'Author'], ['comments', 'Comments'], ['revisions', 'Revisions'], ['page-attributes', 'Page attributes'],
] as const;
const availableTaxonomies = [['category', 'Categories'], ['tag', 'Tags']] as const;

export function PostTypesWorkspace() {
  const query = useSitePostTypes({ retry: false });
  const save = usePutSitePostType();
  const reset = useResetSitePostType();
  const [selectedKey, setSelectedKey] = useState('');
  const [draft, setDraft] = useState<SitePostTypeConfiguration>();
  const [creating, setCreating] = useState(false);
  const fieldEditor = useRef<PostFieldEditingState | undefined>(undefined);
  const onFieldEditingStateChange = useCallback((state?: PostFieldEditingState) => { fieldEditor.current = state; }, []);

  useEffect(() => {
    if (!query.data?.items.length || selectedKey) return;
    setSelectedKey(query.data.items[0]!.definition.key);
  }, [query.data, selectedKey]);
  useEffect(() => {
    if (creating) return;
    const selected = query.data?.items.find((item) => item.definition.key === selectedKey);
    if (selected) setDraft(structuredClone(selected));
  }, [creating, query.data, selectedKey]);

  const source = query.data?.items.find((item) => item.definition.key === selectedKey);
  const dirty = Boolean(draft && (creating || JSON.stringify(draft) !== JSON.stringify(source)));
  useUnsavedChanges(dirty && !save.isPending, 'Discard your unsaved Post Type changes?');

  function select(item: SitePostTypeConfiguration) {
    if (item.definition.key !== selectedKey && fieldEditor.current && !fieldEditor.current.canLeave()) return;
    setCreating(false);
    setSelectedKey(item.definition.key);
    setDraft(structuredClone(item));
    save.reset();
    reset.reset();
  }

  function addType() {
    if (fieldEditor.current && !fieldEditor.current.canLeave()) return;
    setCreating(true);
    setSelectedKey('');
    setDraft(newConfiguration());
    save.reset();
    reset.reset();
  }

  return <main id="admin-main" tabIndex={-1} className="relative p-4 sm:p-5">
    <AdminScreenMeta help="Manage the effective content types for this Site. Site settings can override Core and Plugin defaults without changing their code registrations." />
    <AdminPageHeader title="Post Types" action={<Button size="sm" className="rounded-[2px]" onClick={addType}><Plus className="size-4" aria-hidden="true" />Add Post Type</Button>} />
    {query.error ? <ErrorState title="Post Types unavailable" onRetry={() => query.refetch()} /> : query.isLoading ? (
      <p className="py-6 text-sm text-[var(--text-secondary)]" aria-live="polite">Loading Post Types…</p>
    ) : <div className="grid min-h-[36rem] border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav className="flex overflow-x-auto border-b border-[var(--border)] lg:block lg:overflow-visible lg:border-b-0 lg:border-r" aria-label="Post Types">
        {query.data?.items.map((item) => <button key={item.definition.key} type="button" className={`flex min-h-12 min-w-40 flex-col items-start justify-center gap-0.5 border-r border-[var(--border)] px-3 text-left text-[13px] lg:w-full lg:border-b lg:border-r-0 ${selectedKey === item.definition.key && !creating ? 'bg-[var(--surface-2)] font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--surface-2)]'}`} onClick={() => select(item)}>
          <span className="min-w-0 truncate">{item.definition.labels.name}</span>
          <span className="text-[11px] font-normal text-[var(--text-secondary)]">{item.source === 'site' ? 'Site' : item.overridden ? 'Override' : 'Default'}</span>
        </button>)}
      </nav>
      <section className="min-w-0 p-4">
        {draft ? <PostTypeEditor
          configuration={draft}
          creating={creating}
          dirty={dirty}
          pending={save.isPending || reset.isPending}
          error={save.error ?? reset.error}
          success={save.isSuccess || reset.isSuccess}
          onChange={(next) => { setDraft(next); save.reset(); reset.reset(); }}
          onSave={() => save.mutate({ postType: draft.definition.key, input: inputFrom(draft) }, { onSuccess: (saved) => { setCreating(false); setSelectedKey(saved.definition.key); setDraft(saved); } })}
          onReset={() => draft.revision && reset.mutate({ postType: draft.definition.key, revision: draft.revision }, { onSuccess: () => { setCreating(false); setSelectedKey(''); setDraft(undefined); } })}
          onFieldEditingStateChange={onFieldEditingStateChange}
        /> : <p className="text-sm text-[var(--text-secondary)]">Choose a Post Type.</p>}
      </section>
    </div>}
  </main>;
}

function PostTypeEditor({ configuration, creating, dirty, pending, error, success, onChange, onSave, onReset, onFieldEditingStateChange }: {
  configuration: SitePostTypeConfiguration;
  creating: boolean;
  dirty: boolean;
  pending: boolean;
  error: Error | null;
  success: boolean;
  onChange: (value: SitePostTypeConfiguration) => void;
  onSave: () => void;
  onReset: () => void;
  onFieldEditingStateChange: (state?: PostFieldEditingState) => void;
}) {
  const definition = configuration.definition;
  const [confirmReset, setConfirmReset] = useState(false);
  const changeDefinition = (patch: Partial<typeof definition>) => onChange({ ...configuration, definition: { ...definition, ...patch } });
  const toggleArray = (key: 'editor_features' | 'taxonomies', value: string) => changeDefinition({ [key]: definition[key].includes(value) ? definition[key].filter((item) => item !== value) : [...definition[key], value] });
  const panels: AdminEditorPanelSpec[] = [
    {
      id: 'identity', title: 'Post Type', immovable: true,
      content: <div className="grid grid-cols-12 gap-3 p-3 text-[13px]">
        <Control label="Post Type Name"><Input value={definition.labels.name} maxLength={120} onChange={(event) => changeDefinition({ labels: updatePrimaryLabel(definition.labels, 'name', event.target.value) })} /></Control>
        <Control label="Singular Name"><Input value={definition.labels.singular_name} maxLength={120} onChange={(event) => { const singular = event.target.value; const generatedKey = creating && !definition.key ? slugKey(singular) : definition.key; changeDefinition({ labels: updatePrimaryLabel(definition.labels, 'singular_name', singular), key: generatedKey, rest_base: definition.rest_base || generatedKey }); }} /></Control>
        <Control label="Key"><Input value={definition.key} disabled={!creating} maxLength={60} onChange={(event) => changeDefinition(keyIdentity(definition, event.target.value))} /></Control>
        <Control label="Description" wide><textarea className="min-h-20 w-full border border-[var(--border-strong)] bg-[var(--surface)] p-2 outline-none focus:ring-2 focus:ring-[var(--teal-600)]" maxLength={4000} value={definition.description ?? ''} onChange={(event) => changeDefinition({ description: event.target.value })} /></Control>
        <details className="col-span-12 border-t border-[var(--border)] pt-2">
          <summary className="min-h-9 cursor-pointer py-2 font-medium">Advanced Labels</summary>
          <div className="grid grid-cols-12 gap-3 pt-2">
            <LabelControl label="Add item" name="add_new_item" labels={definition.labels} change={changeDefinition} />
            <LabelControl label="Edit item" name="edit_item" labels={definition.labels} change={changeDefinition} />
            <LabelControl label="View item" name="view_item" labels={definition.labels} change={changeDefinition} />
            <LabelControl label="Search items" name="search_items" labels={definition.labels} change={changeDefinition} />
            <LabelControl label="Empty state" name="not_found" labels={definition.labels} change={changeDefinition} />
          </div>
        </details>
      </div>,
    },
    {
      id: 'built-in-fields', title: 'Built-in Fields', immovable: true,
      content: <OptionGrid options={builtInFields} values={definition.editor_features} onToggle={(value) => toggleArray('editor_features', value)} />,
    },
    {
      id: 'custom-fields', title: 'Custom Field Sections', immovable: true,
      content: <PostFieldSchemaEditor postType={creating ? '' : definition.key} schemaLabel={`${definition.labels.singular_name || 'Post'} Fields`} onEditingStateChange={onFieldEditingStateChange} />,
    },
    {
      id: 'taxonomies', title: 'Taxonomies', region: 'sidebar', immovable: true,
      content: <OptionGrid options={availableTaxonomies} values={definition.taxonomies} onToggle={(value) => toggleArray('taxonomies', value)} singleColumn />,
    },
    {
      id: 'publishing', title: 'Status', region: 'sidebar', immovable: true,
      content: <div className="grid gap-1 p-3 text-[13px]">
        <Check label="Active" checked={configuration.active} onChange={(active) => onChange({ ...configuration, active })} />
        <Check label="Public" checked={definition.public} onChange={(publicValue) => changeDefinition({ public: publicValue })} />
        <Check label="Hierarchical" checked={definition.hierarchical} onChange={(hierarchical) => changeDefinition({ hierarchical })} />
        <Check label="Archive" checked={definition.has_archive === true} onChange={(has_archive) => changeDefinition({ has_archive })} />
      </div>,
    },
    {
      id: 'visibility', title: 'Visibility', region: 'sidebar', initiallyCollapsed: true, immovable: true,
      content: <div className="grid gap-1 p-3 text-[13px]">
        <Check label="Show in admin" checked={definition.show_ui ?? true} onChange={(show_ui) => changeDefinition({ show_ui })} />
        <Check label="Show in menu" checked={definition.show_in_menu === true} onChange={(show_in_menu) => changeDefinition({ show_in_menu })} />
        <Check label="Show in navigation" checked={definition.show_in_nav_menus ?? true} onChange={(show_in_nav_menus) => changeDefinition({ show_in_nav_menus })} />
        <Check label="Show in admin bar" checked={definition.show_in_admin_bar ?? true} onChange={(show_in_admin_bar) => changeDefinition({ show_in_admin_bar })} />
        <Check label="REST API" checked={definition.show_in_rest ?? true} onChange={(show_in_rest) => changeDefinition({ show_in_rest })} />
      </div>,
    },
    {
      id: 'addresses', title: 'Addresses and Menu', region: 'sidebar', initiallyCollapsed: true, immovable: true,
      content: <div className="grid gap-3 p-3 text-[13px]">
        <SidebarControl label="URL base"><Input value={definition.rewrite_base} maxLength={60} onChange={(event) => changeDefinition({ rewrite_base: slugBase(event.target.value) })} /></SidebarControl>
        <SidebarControl label="REST base"><Input value={definition.rest_base ?? definition.key} maxLength={120} onChange={(event) => changeDefinition({ rest_base: slugBase(event.target.value, 120) })} /></SidebarControl>
        <SidebarControl label="Menu order"><Input type="number" min={0} max={1000000} value={definition.menu_order} onChange={(event) => changeDefinition({ menu_order: boundedMenuOrder(event.target.value) })} /></SidebarControl>
        <SidebarControl label="Menu icon"><Input value={definition.menu_icon ?? ''} maxLength={512} onChange={(event) => changeDefinition({ menu_icon: event.target.value || null })} /></SidebarControl>
      </div>,
    },
  ];

  return <div>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
      <div><h2 className="text-base font-semibold text-[var(--text-primary)]">{creating ? 'New Post Type' : definition.labels.name}</h2><p className="text-xs text-[var(--text-secondary)]">{configuration.source === 'site' ? 'Owned by this Site' : configuration.overridden ? `Overrides ${definition.owner}` : `Registered by ${definition.owner}`}</p></div>
      <div className="flex flex-wrap gap-2">
        {!creating && configuration.revision && <Button type="button" size="sm" variant="outline" className="rounded-[2px]" disabled={pending} onClick={() => setConfirmReset(true)}>{configuration.source === 'site' ? <Trash2 className="size-4" aria-hidden="true" /> : <RotateCcw className="size-4" aria-hidden="true" />}{configuration.source === 'site' ? 'Delete Post Type' : 'Use code defaults'}</Button>}
        <Button type="button" size="sm" className="rounded-[2px]" disabled={pending || !dirty || !validIdentity(definition)} onClick={onSave}><Save className="size-4" aria-hidden="true" />{pending ? 'Saving…' : 'Save Post Type'}</Button>
      </div>
    </div>
    {error && <p role="alert" className="mb-3 border-l-4 border-[var(--destructive)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)]">{error instanceof ApiError && error.status === 409 ? 'This Post Type changed elsewhere. Reload and try again.' : 'The Post Type could not be saved. Check its values and try again.'}</p>}
    {success && !error && <p role="status" className="mb-3 border-l-4 border-[var(--success)] bg-[var(--surface-2)] px-3 py-2 text-[13px] text-[var(--text-primary)]">Post Type saved.</p>}
    <AdminEditor ariaLabel={creating ? 'New Post Type' : definition.labels.name} panels={panels} />
    <Dialog open={confirmReset} onOpenChange={(open) => !pending && setConfirmReset(open)}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{configuration.source === 'site' ? `Delete ${definition.labels.singular_name}?` : `Use code defaults for ${definition.labels.singular_name}?`}</DialogTitle>
          <DialogDescription>{configuration.source === 'site' ? 'This removes the Post Type and its field setup. It is allowed only while the Post Type has no content.' : 'This removes the Site override and restores the current Core or Plugin registration.'}</DialogDescription>
        </DialogHeader>
        <DialogBody />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmReset(false)}>Cancel</Button>
          <Button type="button" disabled={pending} onClick={() => { onReset(); setConfirmReset(false); }}>{configuration.source === 'site' ? 'Delete Post Type' : 'Use code defaults'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

type Labels = SitePostTypeConfiguration['definition']['labels'];
type Definition = SitePostTypeConfiguration['definition'];
function generatedLabels(singular: string, plural: string): Labels {
  const one = singular.trim();
  const many = plural.trim();
  return { name: many, singular_name: one, add_new_item: `Add ${one}`, edit_item: `Edit ${one}`, view_item: `View ${one}`, search_items: `Search ${many}`, not_found: `No ${many.toLocaleLowerCase()} found` };
}
function updatePrimaryLabel(labels: Labels, key: 'name' | 'singular_name', value: string): Labels {
  const previous = generatedLabels(labels.singular_name, labels.name);
  const next = generatedLabels(key === 'singular_name' ? value : labels.singular_name, key === 'name' ? value : labels.name);
  return Object.fromEntries(Object.entries(labels).map(([labelKey, current]) => [labelKey, labelKey === key || current === previous[labelKey as keyof Labels] ? next[labelKey as keyof Labels] : current])) as Labels;
}
function keyIdentity(definition: Definition, value: string): Partial<Definition> {
  const key = slugKey(value);
  const previousHuman = humanizeKey(definition.key);
  const nextHuman = humanizeKey(key);
  const namesAreGenerated = !definition.labels.name || (definition.labels.name === pluralize(previousHuman) && definition.labels.singular_name === previousHuman);
  return { key, rest_base: definition.rest_base && definition.rest_base !== slugBase(definition.key) ? definition.rest_base : slugBase(key), labels: namesAreGenerated ? generatedLabels(nextHuman, pluralize(nextHuman)) : definition.labels };
}
function LabelControl({ label, name, labels, change }: { label: string; name: keyof Labels; labels: Labels; change: (patch: Partial<Definition>) => void }) { return <Control label={label}><Input value={labels[name]} maxLength={120} onChange={(event) => change({ labels: { ...labels, [name]: event.target.value } })} /></Control>; }
function Control({ label, wide = false, children }: { label: string; wide?: boolean; children: React.ReactNode }) { return <label className={`${wide ? 'col-span-12' : 'col-span-12 sm:col-span-6'} grid gap-1`}><span className="font-medium">{label}</span>{children}</label>; }
function SidebarControl({ label, children }: { label: string; children: React.ReactNode }) { return <label className="grid gap-1"><span className="font-medium">{label}</span>{children}</label>; }
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}</label>; }
function OptionGrid({ options, values, onToggle, singleColumn = false }: { options: ReadonlyArray<readonly [string, string]>; values: readonly string[]; onToggle: (value: string) => void; singleColumn?: boolean }) { return <div className={`grid gap-x-3 p-3 text-[13px] ${singleColumn ? '' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>{options.map(([value, label]) => <Check key={value} label={label} checked={values.includes(value)} onChange={() => onToggle(value)} />)}</div>; }
function slugKey(value: string) { return value.toLowerCase().replace(/[^a-z0-9.-]+/gu, '-').replace(/-{2,}/gu, '-').replace(/^[.-]+/u, '').slice(0, 60); }
function slugBase(value: string, maximum = 60) { return value.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/-{2,}/gu, '-').replace(/^-+|-+$/gu, '').slice(0, maximum); }
function humanizeKey(value: string) { return value.split(/[.-]/u).filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' '); }
function pluralize(value: string) { return value ? `${value}s` : ''; }
function boundedMenuOrder(value: string) { return Math.min(1_000_000, Math.max(0, Number(value) || 0)); }
function validIdentity(definition: Definition) { return Boolean(definition.key && Object.values(definition.labels).every((label) => label.trim()) && definition.rest_base); }
function newConfiguration(): SitePostTypeConfiguration { return { source: 'site', overridden: false, active: true, revision: null, definition: { key: '', owner: 'site', capability_key: 'core.posts', labels: generatedLabels('', ''), public: true, hierarchical: false, rewrite_base: '', editor_features: ['title', 'editor', 'author', 'revisions'], taxonomies: [], menu_order: 300, description: '', show_ui: true, show_in_menu: true, show_in_nav_menus: true, show_in_admin_bar: true, show_in_rest: true, rest_base: '', menu_position: 300, menu_icon: null, has_archive: false } }; }
function inputFrom(item: SitePostTypeConfiguration): PutSitePostTypeInput { const definition = item.definition; return { revision: item.revision, active: item.active, labels: definition.labels, description: definition.description ?? '', public: definition.public, hierarchical: definition.hierarchical, rewrite_base: definition.rewrite_base, editor_features: definition.editor_features, taxonomies: definition.taxonomies, menu_order: definition.menu_order, show_ui: definition.show_ui ?? true, show_in_menu: definition.show_in_menu === true, show_in_nav_menus: definition.show_in_nav_menus ?? true, show_in_admin_bar: definition.show_in_admin_bar ?? true, show_in_rest: definition.show_in_rest ?? true, rest_base: definition.rest_base ?? definition.key, menu_icon: definition.menu_icon ?? null, has_archive: definition.has_archive === true }; }
