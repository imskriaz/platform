'use client';

import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Eye,
  GripVertical,
  Info,
  Layout,
  Lock,
  Monitor,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Button, cn } from '@alumnicommons/ui';
import type { ProfileField, ProfileSection } from './types';

const platformSections: ProfileSection[] = [
  {
    id: 'identity',
    label: 'Profile header',
    description: 'Protected identity and headline information.',
    source: 'platform',
    locked: true,
    fields: [
      { id: 'full-name', label: 'Full name', key: 'full_name', type: 'text', source: 'platform', required: true, searchable: true, memberEditable: true, visibility: 'public', locked: true },
      { id: 'headline', label: 'Professional headline', key: 'headline', type: 'text', source: 'platform', required: true, searchable: true, memberEditable: true, visibility: 'public' },
      { id: 'location', label: 'Location', key: 'location', type: 'text', source: 'platform', required: false, searchable: true, memberEditable: true, visibility: 'members' },
    ],
  },
  {
    id: 'about',
    label: 'About',
    description: 'Member biography and professional summary.',
    source: 'platform',
    fields: [
      { id: 'bio', label: 'Biography', key: 'biography', type: 'textarea', source: 'platform', required: false, searchable: false, memberEditable: true, visibility: 'public' },
    ],
  },
  {
    id: 'experience',
    label: 'Experience & education',
    description: 'Reusable professional history shared with consent.',
    source: 'platform',
    fields: [
      { id: 'experience-list', label: 'Work experience', key: 'experience', type: 'text', source: 'platform', required: false, searchable: true, memberEditable: true, visibility: 'members' },
      { id: 'education-list', label: 'Education', key: 'education', type: 'text', source: 'platform', required: false, searchable: true, memberEditable: true, visibility: 'members' },
    ],
  },
  {
    id: 'skills',
    label: 'Skills & credentials',
    description: 'Skills, certifications, projects, and languages.',
    source: 'platform',
    fields: [
      { id: 'skills-list', label: 'Skills', key: 'skills', type: 'tags', source: 'platform', required: false, searchable: true, memberEditable: true, visibility: 'public' },
      { id: 'certifications', label: 'Certifications', key: 'certifications', type: 'text', source: 'platform', required: false, searchable: true, memberEditable: true, visibility: 'members' },
    ],
  },
];

const networkSection: ProfileSection = {
  id: 'alumni-details',
  label: 'Alumni details',
  description: 'Fields owned by Global Alumni Network.',
  source: 'network',
  fields: [
    { id: 'graduation-year', label: 'Graduation year', key: 'graduation_year', type: 'select', source: 'network', required: true, searchable: true, memberEditable: true, visibility: 'members' },
    { id: 'student-id', label: 'Student ID', key: 'student_id', type: 'text', source: 'network', required: false, searchable: false, memberEditable: false, visibility: 'private' },
  ],
};

type BuilderMode = 'platform' | 'network' | 'site';

const fieldTypes: Array<{ value: ProfileField['type']; label: string }> = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'select', label: 'Select menu' },
  { value: 'tags', label: 'Tag list' },
  { value: 'date', label: 'Date' },
  { value: 'url', label: 'URL' },
];

export function ProfileBuilder({ mode }: { mode: BuilderMode }) {
  const [sections, setSections] = useState<ProfileSection[]>(mode === 'platform' ? platformSections : [...platformSections, networkSection]);
  const [selectedId, setSelectedId] = useState(mode === 'network' ? 'graduation-year' : 'headline');
  const [expanded, setExpanded] = useState<string[]>(sections.map((section) => section.id));
  const [preview, setPreview] = useState(false);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [saved, setSaved] = useState(true);
  const [publishOpen, setPublishOpen] = useState(false);
  const [published, setPublished] = useState(false);

  const selection = useMemo(() => {
    for (const section of sections) {
      const field = section.fields.find((candidate) => candidate.id === selectedId);
      if (field) return { section, field };
    }
    return null;
  }, [sections, selectedId]);

  const isReadOnly = mode === 'site';
  const canEditSelection = Boolean(selection && !isReadOnly && !selection.field.locked);
  const inheritedCount = sections.filter((section) => section.source === 'platform').length;

  function updateField(patch: Partial<ProfileField>) {
    if (!selection || !canEditSelection) return;
    setSections((current) => current.map((section) => ({
      ...section,
      fields: section.fields.map((field) => field.id === selection.field.id ? { ...field, ...patch } : field),
    })));
    setSaved(false);
    setPublished(false);
  }

  function addField() {
    if (mode !== 'network') return;
    const id = `network-field-${Date.now()}`;
    const field: ProfileField = {
      id,
      label: 'New network field',
      key: `custom_${Date.now()}`,
      type: 'text',
      source: 'network',
      required: false,
      searchable: false,
      memberEditable: true,
      visibility: 'members',
    };
    setSections((current) => current.map((section) => section.id === networkSection.id ? { ...section, fields: [...section.fields, field] } : section));
    setExpanded((current) => Array.from(new Set([...current, networkSection.id])));
    setSelectedId(id);
    setSaved(false);
  }

  function removeField() {
    if (!selection || selection.field.source !== 'network') return;
    setSections((current) => current.map((section) => ({ ...section, fields: section.fields.filter((field) => field.id !== selection.field.id) })));
    setSelectedId('graduation-year');
    setSaved(false);
  }

  function moveSection(id: string, direction: -1 | 1) {
    if (mode !== 'network') return;
    setSections((current) => {
      const index = current.findIndex((section) => section.id === id);
      const next = index + direction;
      if (index < 0 || next < 0 || next >= current.length) return current;
      const clone = [...current];
      [clone[index], clone[next]] = [clone[next], clone[index]];
      return clone;
    });
    setSaved(false);
  }

  return (
    <section id={mode === 'network' ? 'profile-builder' : mode === 'platform' ? 'profile-schema' : 'profile-policy'} className="scroll-mt-6">
      <div className="mb-5 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Badge className={cn('border-0', mode === 'platform' ? 'bg-indigo-100 text-indigo-700' : mode === 'network' ? 'bg-teal-100 text-teal-700' : 'bg-amber-100 text-amber-800')}>
              {mode === 'platform' ? 'Platform base' : mode === 'network' ? 'Network extension' : 'Inherited policy'}
            </Badge>
            <span className="text-xs text-slate-400">Schema v3.2</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-950">
            {mode === 'platform' ? 'Protected profile foundation' : mode === 'network' ? 'Profile builder' : 'Resolved profile policy'}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">
            {mode === 'platform'
              ? 'Define the reusable identity and professional fields every Network inherits.'
              : mode === 'network'
                ? 'Extend the protected Platform schema and control presentation, completion, and visibility across every Site.'
                : 'This Site consumes its Network profile configuration. Structure and privacy rules are read-only here.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isReadOnly && (
            <span className={cn('mr-1 inline-flex items-center gap-1.5 text-xs font-medium', saved ? 'text-emerald-700' : 'text-amber-700')}>
              <CircleDot size={12} /> {saved ? 'Draft saved' : 'Unsaved changes'}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={() => setPreview(true)}><Eye size={14} className="mr-1.5" />Preview</Button>
          {!isReadOnly && (
            <>
              <Button variant="outline" size="sm" onClick={() => setSaved(true)} disabled={saved}><Save size={14} className="mr-1.5" />Save draft</Button>
              <Button size="sm" onClick={() => setPublishOpen(true)}><Sparkles size={14} className="mr-1.5" />{published ? 'Published' : 'Review & publish'}</Button>
            </>
          )}
        </div>
      </div>

      {isReadOnly && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <Lock size={17} className="mt-0.5 shrink-0 text-amber-700" />
          <div><strong>Managed by Global Alumni Network.</strong> Site administrators can style profile components with approved theme tokens, but cannot modify fields, completion rules, or privacy policy.</div>
        </div>
      )}

      <div className="grid min-h-[590px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(300px,0.85fr)_minmax(360px,1.35fr)_minmax(280px,0.8fr)]">
        <div className="border-b border-slate-200 lg:border-b-0 lg:border-r">
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
            <div>
              <p className="text-xs font-semibold text-slate-900">Profile structure</p>
              <p className="text-[11px] text-slate-400">{sections.length} sections · {sections.reduce((total, section) => total + section.fields.length, 0)} fields</p>
            </div>
            {mode === 'network' && <Button size="sm" onClick={addField}><Plus size={13} className="mr-1" />Field</Button>}
          </div>
          <div className="max-h-[535px] overflow-y-auto p-3">
            {sections.map((section, sectionIndex) => {
              const isExpanded = expanded.includes(section.id);
              return (
                <div key={section.id} className="mb-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-2">
                    <GripVertical size={15} className="text-slate-300" />
                    <button type="button" onClick={() => setExpanded((current) => isExpanded ? current.filter((id) => id !== section.id) : [...current, section.id])} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span className="truncate text-xs font-semibold text-slate-800">{section.label}</span>
                    </button>
                    {section.source === 'platform' ? <Lock size={12} className="text-indigo-500" /> : <span className="h-2 w-2 rounded-full bg-teal-500" />}
                    {mode === 'network' && !section.locked && (
                      <span className="flex">
                        <button type="button" onClick={() => moveSection(section.id, -1)} disabled={sectionIndex === 0} className="grid h-6 w-6 place-items-center text-slate-400 hover:text-slate-700 disabled:opacity-20" aria-label={`Move ${section.label} up`}><ArrowUp size={12} /></button>
                        <button type="button" onClick={() => moveSection(section.id, 1)} disabled={sectionIndex === sections.length - 1} className="grid h-6 w-6 place-items-center text-slate-400 hover:text-slate-700 disabled:opacity-20" aria-label={`Move ${section.label} down`}><ArrowDown size={12} /></button>
                      </span>
                    )}
                  </div>
                  {isExpanded && (
                    <div className="space-y-1 p-1.5">
                      {section.fields.map((field) => (
                        <button
                          type="button"
                          key={field.id}
                          onClick={() => setSelectedId(field.id)}
                          className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors', selectedId === field.id ? 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-teal-200' : 'text-slate-600 hover:bg-slate-50')}
                        >
                          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', field.source === 'platform' ? 'bg-indigo-400' : 'bg-teal-500')} />
                          <span className="min-w-0 flex-1 truncate">{field.label}</span>
                          {field.required && <span className="text-rose-500">*</span>}
                          {field.locked && <Lock size={11} className="text-slate-400" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-b border-slate-200 bg-slate-50/60 lg:border-b-0 lg:border-r">
          <div className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700"><Layout size={15} className="text-teal-600" />Member profile canvas</div>
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button type="button" className={cn('grid h-7 w-8 place-items-center rounded-md', device === 'desktop' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-400')} onClick={() => setDevice('desktop')} aria-label="Desktop preview"><Monitor size={14} /></button>
              <button type="button" className={cn('grid h-7 w-8 place-items-center rounded-md', device === 'mobile' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-400')} onClick={() => setDevice('mobile')} aria-label="Mobile preview"><Smartphone size={14} /></button>
            </div>
          </div>
          <div className="flex h-[535px] overflow-y-auto p-4 sm:p-6">
            <div className={cn('mx-auto w-full transition-all', device === 'mobile' ? 'max-w-[330px]' : 'max-w-2xl')}>
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="h-24 bg-gradient-to-r from-slate-900 via-teal-900 to-teal-600" />
                <div className="relative px-5 pb-5">
                  <div className="-mt-9 grid h-[72px] w-[72px] place-items-center rounded-2xl border-4 border-white bg-gradient-to-br from-amber-300 to-orange-500 text-lg font-bold text-slate-900 shadow-sm">AM</div>
                  <div className="mt-3">
                    <h3 className="text-lg font-bold text-slate-950">Alex Morgan</h3>
                    <p className="text-sm text-slate-600">Product leader building trusted alumni communities</p>
                    <p className="mt-1 text-xs text-slate-400">Dhaka, Bangladesh · 540 connections</p>
                  </div>
                </div>
              </div>
              {sections.filter((section) => section.id !== 'identity').map((section) => (
                <div key={section.id} className={cn('mt-3 rounded-2xl border bg-white p-5 shadow-sm', selection?.section.id === section.id ? 'border-teal-300 ring-2 ring-teal-100' : 'border-slate-200')}>
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900">{section.label}</h4>
                    <span className={cn('rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide', section.source === 'platform' ? 'bg-indigo-50 text-indigo-600' : 'bg-teal-50 text-teal-700')}>{section.source}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{section.description}</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {section.fields.map((field) => (
                      <button type="button" onClick={() => setSelectedId(field.id)} key={field.id} className={cn('rounded-xl border p-3 text-left transition-colors', selectedId === field.id ? 'border-teal-300 bg-teal-50/60' : 'border-slate-100 bg-slate-50 hover:border-slate-200')}>
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{field.label}{field.required && ' *'}</span>
                        <span className="mt-1 block text-xs font-medium text-slate-700">{field.type === 'tags' ? 'Strategy · Community · SaaS' : field.type === 'textarea' ? 'Building products that help people stay meaningfully connected…' : 'Member-provided value'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white">
          <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700"><Settings2 size={15} className="text-teal-600" />Field settings</div>
            {selection?.field.source === 'network' && mode === 'network' && <button type="button" onClick={removeField} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete field"><Trash2 size={14} /></button>}
          </div>
          {selection ? (
            <div className="max-h-[535px] space-y-5 overflow-y-auto p-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{selection.field.label}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-400">{selection.field.key}</p>
                  </div>
                  <Badge className={cn('border-0', selection.field.source === 'platform' ? 'bg-indigo-100 text-indigo-700' : 'bg-teal-100 text-teal-700')}>{selection.field.source}</Badge>
                </div>
                {!canEditSelection && (
                  <div className="mt-3 flex gap-2 rounded-lg bg-slate-100 p-3 text-[11px] leading-4 text-slate-600"><Lock size={13} className="mt-0.5 shrink-0" />{isReadOnly ? 'Read-only at Site scope.' : 'This protected Platform identity field cannot be overridden.'}</div>
                )}
              </div>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-600">Field label</span>
                <input value={selection.field.label} onChange={(event) => updateField({ label: event.target.value })} disabled={!canEditSelection} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 disabled:bg-slate-50 disabled:text-slate-500" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-600">Field type</span>
                <select value={selection.field.type} onChange={(event) => updateField({ type: event.target.value as ProfileField['type'] })} disabled={!canEditSelection} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-teal-500 disabled:bg-slate-50">
                  {fieldTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                </select>
              </label>
              <div>
                <p className="mb-2 text-[11px] font-semibold text-slate-600">Behavior</p>
                <div className="space-y-2">
                  <Toggle label="Required for completion" checked={selection.field.required} disabled={!canEditSelection || selection.field.locked} onChange={(checked) => updateField({ required: checked })} />
                  <Toggle label="Searchable in directory" checked={selection.field.searchable} disabled={!canEditSelection} onChange={(checked) => updateField({ searchable: checked })} />
                  <Toggle label="Member can edit" checked={selection.field.memberEditable} disabled={!canEditSelection} onChange={(checked) => updateField({ memberEditable: checked })} />
                </div>
              </div>
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-slate-600">Default visibility</span>
                <select value={selection.field.visibility} onChange={(event) => updateField({ visibility: event.target.value as ProfileField['visibility'] })} disabled={!canEditSelection} className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none focus:border-teal-500 disabled:bg-slate-50">
                  <option value="public">Public</option><option value="members">Network members</option><option value="connections">Connections</option><option value="private">Private</option>
                </select>
                <p className="mt-2 flex gap-1.5 text-[10px] leading-4 text-slate-400"><Info size={12} className="mt-0.5 shrink-0" />Members may choose a more private option, but never a more public one.</p>
              </label>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700"><ShieldCheck size={13} className="text-teal-600" />Inheritance path</p>
                <div className="mt-3 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wide text-slate-500">
                  <span className="rounded bg-indigo-100 px-1.5 py-1 text-indigo-700">Platform</span><ChevronRight size={10} /><span className="rounded bg-teal-100 px-1.5 py-1 text-teal-700">Network</span><ChevronRight size={10} /><span className="rounded bg-slate-200 px-1.5 py-1">Site render</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid h-[535px] place-items-center p-8 text-center text-xs text-slate-400">Select a field to inspect its policies.</div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Inherited sections" value={String(inheritedCount)} detail="Protected Platform source" />
        <Stat label="Network fields" value={String(sections.filter((section) => section.source === 'network').reduce((total, section) => total + section.fields.length, 0))} detail="Isolated to this Network" />
        <Stat label="Affected profiles" value="2,841" detail="Review before publishing" />
      </div>

      {preview && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Profile preview">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-slate-100 shadow-2xl">
            <div className="flex h-14 shrink-0 items-center border-b border-slate-200 bg-white px-4">
              <button type="button" onClick={() => setPreview(false)} className="flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900"><ArrowLeft size={15} />Back to builder</button>
              <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">Draft preview</span>
            </div>
            <div className="overflow-y-auto p-6">
              <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                <div className="flex items-center gap-4"><span className="grid h-16 w-16 place-items-center rounded-2xl bg-teal-100 font-bold text-teal-800">AM</span><div><h3 className="text-xl font-bold">Alex Morgan</h3><p className="text-sm text-slate-500">Product leader building trusted alumni communities</p></div></div>
                <div className="mt-8 space-y-6">{sections.slice(1).map((section) => <div key={section.id}><h4 className="border-b border-slate-100 pb-2 text-sm font-bold">{section.label}</h4><p className="pt-3 text-sm leading-6 text-slate-500">{section.description}</p></div>)}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {publishOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="publish-title">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 p-5"><div><p className="text-[10px] font-bold uppercase tracking-widest text-teal-700">Pre-publish review</p><h3 id="publish-title" className="mt-1 text-lg font-bold text-slate-950">Publish profile schema v3.3</h3></div><button type="button" onClick={() => setPublishOpen(false)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X size={16} /></button></div>
            <div className="space-y-3 p-5">
              <ReviewRow icon={Check} tone="green" title="No invalid legacy values" detail="2,841 member profiles passed validation." />
              <ReviewRow icon={Users} tone="teal" title="2,841 affected profiles" detail="The resolved schema updates across 3 Sites." />
              <ReviewRow icon={AlertTriangle} tone="amber" title="18 incomplete profiles" detail="Members will be prompted for Graduation year." />
              <div className="rounded-xl bg-slate-50 p-4 text-xs leading-5 text-slate-600">Publishing creates an immutable version. All Sites inherit it immediately; you can roll back to v3.2 without deleting member values.</div>
            </div>
            <div className="flex justify-between border-t border-slate-200 bg-slate-50 p-4"><Button variant="ghost" size="sm"><RotateCcw size={14} className="mr-1.5" />Compare v3.2</Button><div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setPublishOpen(false)}>Cancel</Button><Button size="sm" onClick={() => { setSaved(true); setPublished(true); setPublishOpen(false); }}><Sparkles size={14} className="mr-1.5" />Publish version</Button></div></div>
          </div>
        </div>
      )}
    </section>
  );
}

function Toggle({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  return <label className={cn('flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-[11px] font-medium text-slate-700', disabled && 'bg-slate-50 text-slate-400')}><span>{label}</span><button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cn('relative h-5 w-9 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-teal-600' : 'bg-slate-300')}><span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all', checked ? 'left-[18px]' : 'left-0.5')} /></button></label>;
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p><div className="mt-1 flex items-end justify-between gap-3"><span className="text-xl font-bold text-slate-950">{value}</span><span className="text-right text-[10px] text-slate-400">{detail}</span></div></div>;
}

function ReviewRow({ icon: Icon, tone, title, detail }: { icon: typeof Check; tone: 'green' | 'teal' | 'amber'; title: string; detail: string }) {
  const classes = tone === 'green' ? 'bg-emerald-50 text-emerald-700' : tone === 'teal' ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700';
  return <div className="flex items-start gap-3 rounded-xl border border-slate-200 p-3"><span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-lg', classes)}><Icon size={15} /></span><div><p className="text-xs font-semibold text-slate-800">{title}</p><p className="mt-0.5 text-[11px] text-slate-500">{detail}</p></div></div>;
}
