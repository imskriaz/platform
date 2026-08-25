'use client';

import {
  conditionOperators,
  fieldSettingPaths,
  fieldRenderTypes,
  fieldTypes,
  renderTypesForFieldType,
  type ConditionOperator,
  type FieldCondition,
  type FieldConditionImpact,
  type FieldDefinition,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldSettingPath,
  type FieldSource,
  type FieldSourceKind,
  type FieldScalarValue,
  type FieldType,
  type FieldValue,
  type FieldVisibilityRule,
} from '@alumnicommons/field';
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
} from '@alumnicommons/ui';
import {
  AlignLeft,
  BadgeDollarSign,
  Calculator,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  CircleDot,
  Clock3,
  EyeOff,
  FileUp,
  Grid2X2,
  GripVertical,
  Hash,
  Image as ImageIcon,
  Link,
  LockKeyhole,
  Mail,
  MapPin,
  Minus,
  PenTool,
  Percent,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Star,
  TextCursorInput,
  ToggleLeft,
  Trash2,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  addFieldPreset,
  addContainer,
  addPage,
  findField,
  findGroup,
  fieldWithType,
  flattenFields,
  flattenGroups,
  insertionGroupKey,
  moveFieldToGroup,
  removeSelection,
  resizeField,
  type FieldPreset,
  type FieldSelection,
  updateField,
  updateGroup,
} from './fieldBuilderModel';

type InspectorTab = 'general' | 'display' | 'input' | 'suggestions' | 'conditions';
type SettingsDraft =
  | { kind: 'field'; value: FieldDefinition }
  | { kind: 'group'; value: FieldGroupDefinition };

type PaletteField = { key: string; type: FieldType; label: string; icon: LucideIcon; preset?: FieldPreset };
type PaletteCategory = { key: string; label: string; fields: readonly PaletteField[] };

const fieldPalette: readonly PaletteCategory[] = [
  {
    key: 'basic-information',
    label: 'Basic information',
    fields: [
      { key: 'name', type: 'text', label: 'Name', icon: UserRound, preset: 'name' },
      { key: 'address', type: 'textarea', label: 'Address', icon: MapPin, preset: 'address' },
      { key: 'phone', type: 'phone', label: 'Phone', icon: Phone },
      { key: 'email', type: 'email', label: 'Email', icon: Mail },
      { key: 'website', type: 'url', label: 'Website', icon: Link },
    ],
  },
  {
    key: 'text',
    label: 'Text',
    fields: [
      { key: 'single-line', type: 'text', label: 'Single line', icon: TextCursorInput },
      { key: 'paragraph', type: 'textarea', label: 'Paragraph', icon: AlignLeft },
      { key: 'password', type: 'password', label: 'Password', icon: LockKeyhole },
    ],
  },
  {
    key: 'numbers',
    label: 'Numbers',
    fields: [
      { key: 'number', type: 'number', label: 'Number', icon: Hash },
      { key: 'decimal', type: 'number', label: 'Decimal', icon: Hash, preset: 'decimal' },
      { key: 'currency', type: 'number', label: 'Currency', icon: BadgeDollarSign, preset: 'currency' },
      { key: 'percentage', type: 'number', label: 'Percentage', icon: Percent, preset: 'percentage' },
      { key: 'calculated', type: 'number', label: 'Calculated', icon: Calculator, preset: 'calculated' },
    ],
  },
  {
    key: 'choices',
    label: 'Choices',
    fields: [
      { key: 'dropdown', type: 'select', label: 'Dropdown', icon: ChevronDown },
      { key: 'single-choice', type: 'radio', label: 'Single choice', icon: CircleDot },
      { key: 'multiple-choice', type: 'checkbox', label: 'Multiple choice', icon: CheckSquare },
      { key: 'yes-no', type: 'toggle', label: 'Yes / No', icon: ToggleLeft },
      { key: 'rating', type: 'radio', label: 'Rating', icon: Star, preset: 'rating' },
      { key: 'opinion-scale', type: 'radio', label: 'Opinion scale', icon: Hash, preset: 'opinion_scale' },
      { key: 'consent', type: 'toggle', label: 'Consent', icon: ShieldCheck, preset: 'consent' },
    ],
  },
  {
    key: 'date-time',
    label: 'Date and time',
    fields: [
      { key: 'date', type: 'date', label: 'Date', icon: CalendarDays },
      { key: 'date-time', type: 'datetime', label: 'Date & time', icon: CalendarDays },
      { key: 'time', type: 'text', label: 'Time', icon: Clock3, preset: 'time' },
      { key: 'month', type: 'text', label: 'Month', icon: CalendarDays, preset: 'month' },
    ],
  },
  {
    key: 'uploads',
    label: 'Uploads',
    fields: [
      { key: 'file-upload', type: 'file', label: 'File upload', icon: FileUp },
      { key: 'image-upload', type: 'file', label: 'Image upload', icon: ImageIcon, preset: 'image' },
      { key: 'signature', type: 'file', label: 'Signature', icon: PenTool, preset: 'signature' },
    ],
  },
  {
    key: 'advanced',
    label: 'Advanced',
    fields: [
      { key: 'hidden-value', type: 'hidden', label: 'Hidden value', icon: EyeOff },
    ],
  },
] as const;

const tabs: Array<{ key: InspectorTab; label: string }> = [
  { key: 'general', label: 'General' },
  { key: 'display', label: 'Display' },
  { key: 'input', label: 'Input' },
  { key: 'suggestions', label: 'Suggestions' },
  { key: 'conditions', label: 'Conditions' },
];

export function FieldSchemaBuilder({
  definition,
  onChange,
  mode,
  schemaLabel,
}: {
  definition: FieldSchemaDefinition;
  onChange: (definition: FieldSchemaDefinition) => void;
  mode: 'definition' | 'override';
  schemaLabel: string;
}) {
  const firstSelection = useMemo(() => definition.groups[0]
    ? { kind: 'group' as const, key: definition.groups[0].key }
    : undefined, [definition.groups]);
  const [selection, setSelection] = useState<FieldSelection | undefined>(firstSelection);
  const [settingsDraft, setSettingsDraft] = useState<SettingsDraft>();
  const [createdBaseline, setCreatedBaseline] = useState<FieldSchemaDefinition>();
  const [fieldTargetGroupKey, setFieldTargetGroupKey] = useState<string>();
  const [draggedFieldKey, setDraggedFieldKey] = useState<string>();
  const pointerDrag = useRef<{ fieldKey: string; startX: number; startY: number; moved: boolean } | undefined>(undefined);
  const [activePageKey, setActivePageKey] = useState<string | undefined>(definition.groups[0]?.key);
  const selectedGroup = settingsDraft?.kind === 'group' ? settingsDraft.value : undefined;
  const selectedField = settingsDraft?.kind === 'field' ? settingsDraft.value : undefined;
  const selectedGroupIsPage = Boolean(selectedGroup && definition.groups.some((group) => group.key === selectedGroup.key));
  const allFields = useMemo(() => flattenFields(definition.groups), [definition.groups]);

  useEffect(() => {
    if (selection?.kind === 'group' && !findGroup(definition, selection.key)) setSelection(firstSelection);
    if (selection?.kind === 'field' && !findField(definition, selection.key)) setSelection(firstSelection);
    if (!definition.groups.some((group) => group.key === activePageKey)) setActivePageKey(definition.groups[0]?.key);
  }, [activePageKey, definition, firstSelection, selection]);

  const edit = (nextSelection: FieldSelection) => {
    setSelection(nextSelection);
    const value = nextSelection.kind === 'field'
      ? findField(definition, nextSelection.key)
      : findGroup(definition, nextSelection.key);
    if (value) setSettingsDraft({ kind: nextSelection.kind, value: structuredClone(value) } as SettingsDraft);
    const owningPage = nextSelection.kind === 'group'
      ? definition.groups.find((page) => page.key === nextSelection.key)
      : definition.groups.find((page) => flattenGroups([page]).some((group) => group.fields.some((field) => field.key === nextSelection.key)));
    if (owningPage) setActivePageKey(owningPage.key);
    if (nextSelection.kind === 'field') {
      setFieldTargetGroupKey(flattenGroups(definition.groups).find((group) => group.fields.some((field) => field.key === nextSelection.key))?.key);
    }
    setCreatedBaseline(undefined);
  };

  const createBasicElement = (fieldType: FieldType, label: string, preset: FieldPreset = 'default') => {
    let schema = definition;
    let groupKey = insertionGroupKey(schema, selection);
    let createdPageKey: string | undefined;
    if (!groupKey) {
      const page = addPage(schema);
      schema = page.schema;
      groupKey = page.groupKey;
      createdPageKey = page.groupKey;
    }
    const result = addFieldPreset(schema, groupKey, fieldType, label, preset);
    onChange(result.schema);
    setSelection({ kind: 'field', key: result.fieldKey });
    setSettingsDraft({ kind: 'field', value: structuredClone(findField(result.schema, result.fieldKey)!) });
    setFieldTargetGroupKey(groupKey);
    setCreatedBaseline(definition);
    if (createdPageKey) setActivePageKey(createdPageKey);
  };

  const createPageElement = () => {
    const result = addPage(definition);
    onChange(result.schema);
    setActivePageKey(result.groupKey);
    setSelection({ kind: 'group', key: result.groupKey });
    setSettingsDraft(undefined);
    setFieldTargetGroupKey(undefined);
    setCreatedBaseline(undefined);
  };

  const createContainerElement = () => {
    let schema = definition;
    let parentKey = insertionGroupKey(schema, selection);
    let createdPageKey: string | undefined;
    if (!parentKey) {
      const page = addPage(schema);
      schema = page.schema;
      parentKey = page.groupKey;
      createdPageKey = page.groupKey;
    }
    const result = addContainer(schema, parentKey);
    onChange(result.schema);
    setSelection({ kind: 'group', key: result.groupKey });
    setSettingsDraft({ kind: 'group', value: structuredClone(findGroup(result.schema, result.groupKey)!) });
    setFieldTargetGroupKey(undefined);
    setCreatedBaseline(definition);
    if (createdPageKey) setActivePageKey(createdPageKey);
  };

  const closeSettings = () => {
    if (createdBaseline) onChange(createdBaseline);
    setSettingsDraft(undefined);
    setCreatedBaseline(undefined);
    setFieldTargetGroupKey(undefined);
  };

  const applySettings = () => {
    if (!settingsDraft) return;
    let next = settingsDraft.kind === 'field'
      ? updateField(definition, settingsDraft.value.key, () => settingsDraft.value)
      : updateGroup(definition, settingsDraft.value.key, () => settingsDraft.value);
    if (settingsDraft.kind === 'field' && fieldTargetGroupKey) {
      const owner = flattenGroups(definition.groups).find((group) => group.fields.some((field) => field.key === settingsDraft.value.key));
      if (owner && owner.key !== fieldTargetGroupKey) {
        next = moveFieldToGroup(next, settingsDraft.value.key, fieldTargetGroupKey, findGroup(next, fieldTargetGroupKey)?.fields.length ?? 0);
      }
    }
    onChange(next);
    setSettingsDraft(undefined);
    setCreatedBaseline(undefined);
    setFieldTargetGroupKey(undefined);
  };

  const removeSelected = () => {
    if (!selection) return;
    onChange(removeSelection(definition, selection));
    setSettingsDraft(undefined);
    setCreatedBaseline(undefined);
    setFieldTargetGroupKey(undefined);
    setSelection(undefined);
  };

  const beginPointerDrag = (fieldKey: string, event: React.PointerEvent<HTMLElement>) => {
    const actionButton = (event.target as HTMLElement).closest<HTMLButtonElement>('button[aria-label]');
    if (event.button !== 0 || actionButton || (event.target as HTMLElement).closest('input, textarea, select')) return;
    pointerDrag.current = { fieldKey, startX: event.clientX, startY: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const updatePointerDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = pointerDrag.current;
    if (!drag || drag.moved) return;
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.moved = true;
    setDraggedFieldKey(drag.fieldKey);
  };

  const finishPointerDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = pointerDrag.current;
    pointerDrag.current = undefined;
    if (!drag?.moved) return;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const grid = target?.closest<HTMLElement>('[data-layout-grid]');
    if (!grid) {
      setDraggedFieldKey(undefined);
      return;
    }
    const targetField = target?.closest<HTMLElement>('[data-field-key]');
    const fields = Array.from(grid.querySelectorAll<HTMLElement>(':scope > [data-field-key]'));
    const index = targetField ? Math.max(0, fields.indexOf(targetField)) : fields.length;
    onChange(moveFieldToGroup(definition, drag.fieldKey, grid.dataset.layoutGrid!, index));
    setDraggedFieldKey(undefined);
  };

  const cancelPointerDrag = () => {
    pointerDrag.current = undefined;
    setDraggedFieldKey(undefined);
  };

  return (
    <>
      <section className="min-w-0 border border-[var(--border-strong)] bg-white" aria-label={`${schemaLabel} builder`}>
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] bg-[#f6f7f7] px-3 sm:px-4">
          <div className="min-w-0">
            <h2 className="truncate text-[13px] font-semibold">{schemaLabel} builder</h2>
            <p className="truncate text-xs text-[var(--text-secondary)]">Choose an element, then select it on the canvas to edit.</p>
          </div>
        </div>
        <div className="mx-auto grid max-w-7xl gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="min-w-0">
            {definition.groups.length > 0 && (
            <Tabs value={activePageKey ?? ''} onValueChange={(pageKey) => { setActivePageKey(pageKey); setSelection({ kind: 'group', key: pageKey }); }}>
              {definition.groups.map((group) => (
                <TabsContent key={group.key} value={group.key} className="min-h-64 bg-[#f6f7f7] p-2.5">
                  <PreviewGroup
                    group={group}
                    isPage
                    draggedFieldKey={draggedFieldKey}
                    selection={selection}
                    onDragEnd={() => setDraggedFieldKey(undefined)}
                    onDragStart={setDraggedFieldKey}
                    onDropField={(fieldKey, groupKey, index) => {
                      onChange(moveFieldToGroup(definition, fieldKey, groupKey, index));
                      setDraggedFieldKey(undefined);
                    }}
                    onEdit={edit}
                    onResizeField={(fieldKey, direction) => onChange(resizeField(definition, fieldKey, direction))}
                    onPointerStart={beginPointerDrag}
                    onPointerMove={updatePointerDrag}
                    onPointerEnd={finishPointerDrag}
                    onPointerCancel={cancelPointerDrag}
                  />
                </TabsContent>
              ))}
              <div className="flex min-w-0 items-end border border-t-0 border-[var(--border-strong)] bg-[#e5e5e5] px-1 pt-1" aria-label="Page tabs">
                <span className="shrink-0 px-2 pb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">Pages</span>
                <TabsList aria-label={`${schemaLabel} pages`} className="min-w-0 flex-1 border-0 bg-transparent">
                  {definition.groups.map((group) => <TabsTrigger key={group.key} value={group.key} className="min-h-10 border-[var(--border-strong)] px-3 text-[12px] sm:min-h-8">{group.label || `Page ${group.sort_order + 1}`}</TabsTrigger>)}
                  {mode === 'definition' && <button type="button" className="grid min-h-10 min-w-10 shrink-0 place-items-center text-[#2271b1] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2271b1] sm:min-h-8 sm:min-w-8" aria-label="Add page" title="Add page" onClick={createPageElement}><Plus className="h-4 w-4" aria-hidden="true" /></button>}
                </TabsList>
              </div>
            </Tabs>
            )}
            {definition.groups.length === 0 && (
            <div className="grid min-h-52 place-items-center border border-dashed border-[var(--border-strong)] bg-[#fcfcfc] p-5 text-center">
              <div>
                <p className="text-sm font-medium">Start your first page.</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">Add a page here or choose a field and the first page will be created for you.</p>
                {mode === 'definition' && <Button type="button" size="sm" variant="outline" className="mt-3 rounded-[2px]" onClick={createPageElement}>Add first page</Button>}
              </div>
            </div>
            )}
          </div>
          {mode === 'definition' && <ElementPickerPanel onAddField={createBasicElement} onAddContainer={createContainerElement} />}
        </div>
      </section>

      <Dialog open={Boolean(settingsDraft)} onOpenChange={(open) => { if (!open) closeSettings(); }}>
        <DialogContent className="max-h-[min(90vh,760px)] max-w-4xl overflow-hidden p-0">
          <DialogHeader className="border-b border-[var(--border)] px-4 py-3">
            <DialogTitle>{selectedField?.general.label || selectedGroup?.label || 'Element settings'}</DialogTitle>
            <DialogDescription>{mode === 'override' ? 'Edit the settings this Network may override.' : selectedField ? 'Configure this field.' : 'Configure this layout element.'}</DialogDescription>
          </DialogHeader>
          <DialogBody className="min-h-0 overflow-y-auto p-0">
            {selectedField ? (
              <>
                {mode === 'definition' && (
                  <div className="border-b border-[var(--border)] bg-[#f6f7f7] px-4 py-3">
                    <Control label="Place in" htmlFor="field-placement">
                      <select id="field-placement" className={controlClass} value={fieldTargetGroupKey} onChange={(event) => setFieldTargetGroupKey(event.target.value)}>
                        {flattenGroups(definition.groups).map((group) => <option key={group.key} value={group.key}>{definition.groups.some((page) => page.key === group.key) ? `Page: ${group.label}` : `Container: ${group.label}`}</option>)}
                      </select>
                    </Control>
                  </div>
                )}
                <FieldInspector
                  field={selectedField}
                  allFields={allFields}
                  identityLocked={mode === 'override'}
                  onChange={(field) => setSettingsDraft({ kind: 'field', value: field })}
                />
              </>
            ) : selectedGroup ? (
              <GroupInspector
                group={selectedGroup}
                isPage={selectedGroupIsPage}
                identityLocked={mode === 'override'}
                onChange={(group) => setSettingsDraft({ kind: 'group', value: group })}
              />
            ) : null}
          </DialogBody>
          <DialogFooter className="border-t border-[var(--border)] bg-[#f6f7f7] px-4 py-3">
            {selection && mode === 'definition' && <div className="mr-auto flex items-center gap-1">
              <IconButton label="Remove element" danger onClick={removeSelected}><Trash2 /></IconButton>
            </div>}
            <Button type="button" variant="outline" onClick={closeSettings}>Cancel</Button>
            <Button type="button" onClick={applySettings}>Apply</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ElementPickerPanel({
  onAddField,
  onAddContainer,
}: {
  onAddField: (fieldType: FieldType, label: string, preset?: FieldPreset) => void;
  onAddContainer: () => void;
}) {
  const [search, setSearch] = useState('');
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const categories = fieldPalette
    .map((category) => ({
      ...category,
      fields: category.fields.filter((field) => `${category.label} ${field.label}`.toLocaleLowerCase().includes(normalizedSearch)),
    }))
    .filter((category) => category.fields.length > 0);
  return (
    <aside className="h-fit max-h-[min(76vh,760px)] overflow-y-auto border border-[var(--border-strong)] bg-[#f6f7f7] lg:sticky lg:top-4" aria-label="Field library">
      <div className="sticky top-0 z-10 border-b border-[var(--border)] bg-[#f6f7f7] p-3">
        <h3 className="text-[13px] font-semibold">Add fields</h3>
        <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">Select a field to add it to the current page.</p>
        <label className="relative mt-3 block">
          <span className="sr-only">Search fields</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
          <Input type="search" value={search} className="h-10 rounded-[2px] bg-white pl-8 text-[13px]" placeholder="Search fields" onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      <div className="space-y-3 p-3">
        {normalizedSearch === '' && (
          <section aria-labelledby="field-library-layout">
            <h4 id="field-library-layout" className="mb-2 text-xs font-semibold">Layout</h4>
            <div className="grid grid-cols-3 gap-2">
              <PaletteButton label="Container" icon={Grid2X2} onClick={onAddContainer} />
            </div>
          </section>
        )}

        {categories.map((category) => (
          <section key={category.key} aria-labelledby={`field-library-${category.key}`}>
            <h4 id={`field-library-${category.key}`} className="mb-2 text-xs font-semibold">{category.label}</h4>
            <div className="grid grid-cols-3 gap-2">
              {category.fields.map((field) => <PaletteButton key={field.key} label={field.label} icon={field.icon} onClick={() => onAddField(field.type, field.label, field.preset)} />)}
            </div>
          </section>
        ))}

        {categories.length === 0 && <p className="border border-dashed border-[var(--border-strong)] bg-white p-3 text-center text-xs text-[var(--text-secondary)]">No fields match “{search.trim()}”.</p>}
      </div>
    </aside>
  );
}

function PaletteButton({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      className="group grid min-h-16 min-w-0 place-items-center gap-1 border border-[var(--border)] bg-white px-1.5 py-1.5 text-center text-[11px] font-medium leading-4 text-[var(--text-primary)] transition-colors hover:border-[#2271b1] hover:bg-[#f0f6fc] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2271b1] disabled:cursor-not-allowed disabled:bg-[#f0f0f1] disabled:text-[#8c8f94] sm:min-h-[68px]"
      title={label}
      onClick={onClick}
    >
      <Icon className="h-5 w-5 text-[#2271b1] group-disabled:text-[#a7aaad]" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function PreviewGroup({
  draggedFieldKey,
  group,
  isPage = false,
  onDragEnd,
  onDragStart,
  onDropField,
  onEdit,
  onResizeField,
  onPointerStart,
  onPointerMove,
  onPointerEnd,
  onPointerCancel,
  selection,
}: {
  draggedFieldKey?: string;
  group: FieldGroupDefinition;
  isPage?: boolean;
  selection?: FieldSelection;
  onDragEnd: () => void;
  onDragStart: (fieldKey: string) => void;
  onDropField: (fieldKey: string, groupKey: string, index: number) => void;
  onEdit: (selection: FieldSelection) => void;
  onResizeField: (fieldKey: string, direction: -1 | 1) => void;
  onPointerStart: (fieldKey: string, event: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerEnd: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
}) {
  return (
    <section className={`mb-3 border bg-white ${selection?.kind === 'group' && selection.key === group.key ? 'border-[#2271b1] ring-1 ring-[#2271b1]' : 'border-[var(--border)]'}`}>
      <button type="button" className="block min-h-11 w-full border-b border-[var(--border)] bg-[#f6f7f7] px-3 py-2 text-left hover:bg-[#f0f6fc] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#2271b1]" onClick={() => onEdit({ kind: 'group', key: group.key })}>
        {isPage && <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wide text-[#2271b1]">Page {group.sort_order + 1}</span>}
        <span className="block text-[13px] font-semibold">{group.label || (isPage ? 'Untitled page' : 'Untitled container')}{group.repeat && <span className="ml-2 text-[11px] font-medium text-[#2271b1]">Repeater</span>}</span>
        {group.description && <span className="mt-1 block text-xs text-[var(--text-secondary)]">{group.description}</span>}
      </button>
      <div
        className={`m-3 grid min-h-16 grid-cols-12 gap-3 border border-dashed p-2 ${draggedFieldKey ? 'border-[#2271b1] bg-[#f0f6fc]' : 'border-transparent'}`}
        data-layout-grid={group.key}
        onDragOver={(event) => { if (draggedFieldKey) event.preventDefault(); }}
        onDrop={(event) => {
          if (!draggedFieldKey) return;
          event.preventDefault();
          onDropField(draggedFieldKey, group.key, group.fields.length);
        }}
      >
        {group.fields.filter((field) => !field.input.remove_field).map((field, index) => (
          <div
            draggable
            key={field.key}
            data-field-key={field.key}
            className={`group relative col-span-12 min-w-0 border bg-white shadow-sm sm:col-span-[var(--field-span)] ${draggedFieldKey === field.key ? 'opacity-50' : ''} ${selection?.kind === 'field' && selection.key === field.key ? 'border-[#2271b1] ring-1 ring-[#2271b1]' : 'border-[var(--border)] hover:border-[#8c8f94]'}`}
            style={{ '--field-span': field.general.width } as React.CSSProperties}
            onDragEnd={onDragEnd}
            onDragOver={(event) => { if (draggedFieldKey) event.preventDefault(); }}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', field.key);
              onDragStart(field.key);
            }}
            onPointerDown={(event) => onPointerStart(field.key, event)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerCancel}
            onDrop={(event) => {
              if (!draggedFieldKey) return;
              event.preventDefault();
              event.stopPropagation();
              onDropField(draggedFieldKey, group.key, index);
            }}
          >
            <div className="flex min-h-8 items-center justify-between border-b border-[var(--border)] bg-[#f6f7f7] px-1.5 text-[11px] text-[var(--text-secondary)]">
              <span className="flex items-center gap-1"><GripVertical className="h-3.5 w-3.5" aria-hidden="true" /> {field.general.width}/12{field.repeat && ' · Repeater'}</span>
              <span className="flex items-center">
                <button type="button" className="grid h-7 w-7 place-items-center hover:bg-white focus:outline-none focus:ring-2 focus:ring-[#2271b1]" aria-label={`Make ${field.general.label} narrower`} onClick={() => onResizeField(field.key, -1)}><Minus className="h-3.5 w-3.5" /></button>
                <button type="button" className="grid h-7 w-7 place-items-center hover:bg-white focus:outline-none focus:ring-2 focus:ring-[#2271b1]" aria-label={`Make ${field.general.label} wider`} onClick={() => onResizeField(field.key, 1)}><Plus className="h-3.5 w-3.5" /></button>
              </span>
            </div>
            <button type="button" className="block w-full p-3 text-left focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#2271b1]" onClick={() => onEdit({ kind: 'field', key: field.key })}>
              {field.general.label_visibility === 'visible' && <span className="mb-1 block text-[13px] font-semibold">{field.general.label}{field.input.required && <span className="ml-1 text-red-700">*</span>}</span>}
              <FieldPreviewControl field={field} />
              {field.general.description && <span className="mt-1 block text-xs text-[var(--text-secondary)]">{field.general.description}</span>}
            </button>
          </div>
        ))}
      </div>
      {group.groups.length > 0 && <div className="mx-3 mb-3 mt-4 border-l-2 border-[var(--border)] pl-3">{group.groups.map((child) => <PreviewGroup key={child.key} group={child} draggedFieldKey={draggedFieldKey} selection={selection} onDragEnd={onDragEnd} onDragStart={onDragStart} onDropField={onDropField} onEdit={onEdit} onResizeField={onResizeField} onPointerStart={onPointerStart} onPointerMove={onPointerMove} onPointerEnd={onPointerEnd} onPointerCancel={onPointerCancel} />)}</div>}
    </section>
  );
}

function FieldPreviewControl({ field }: { field: FieldDefinition }) {
  const label = field.general.placeholder || previewLabel(field);
  const frame = 'block min-h-9 border border-[var(--border-strong)] bg-[#f6f7f7] px-2 py-2 text-[13px] font-normal text-[var(--text-secondary)]';

  if (field.field_type === 'textarea') return <span className={`${frame} min-h-16`}>{label}</span>;
  if (field.field_type === 'select') return <span className={`${frame} flex items-center justify-between`}><span>{label}</span><ChevronDown className="h-4 w-4" aria-hidden="true" /></span>;
  if (field.field_type === 'radio') return <span className="grid gap-1.5 py-1 text-[12px] font-normal text-[var(--text-secondary)]"><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] bg-white" />Option one</span><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] bg-white" />Option two</span></span>;
  if (field.field_type === 'checkbox') return <span className="grid gap-1.5 py-1 text-[12px] font-normal text-[var(--text-secondary)]"><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 border border-[var(--border-strong)] bg-white" />Option one</span><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 border border-[var(--border-strong)] bg-white" />Option two</span></span>;
  if (field.field_type === 'toggle') return <span className="flex min-h-9 items-center gap-2 text-[12px] font-normal text-[var(--text-secondary)]"><span className="relative h-5 w-9 rounded-full bg-[#c3c4c7]"><span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm" /></span>No</span>;
  if (field.field_type === 'file') return <span className="flex min-h-14 items-center justify-center gap-2 border border-dashed border-[var(--border-strong)] bg-[#f6f7f7] px-2 py-2 text-[12px] font-normal text-[var(--text-secondary)]"><FileUp className="h-4 w-4" aria-hidden="true" />Choose a file</span>;
  if (field.field_type === 'hidden') return <span className="inline-flex min-h-8 items-center gap-1.5 border border-dashed border-[var(--border-strong)] bg-[#f6f7f7] px-2 text-[12px] font-normal text-[var(--text-secondary)]"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />Not shown to respondents</span>;
  return <span className={frame}>{label}</span>;
}

function GroupInspector({ group, identityLocked, isPage, onChange }: { group: FieldGroupDefinition; identityLocked: boolean; isPage: boolean; onChange: (group: FieldGroupDefinition) => void }) {
  const columnLayout = directFieldColumnLayout(group);
  return (
    <div className="space-y-4 p-4">
        <Control label={isPage ? 'Page label' : 'Container label'} htmlFor="group-label" hint={identityLocked ? 'The inherited layout identity remains unchanged.' : undefined}><Input id="group-label" value={group.label} maxLength={160} onChange={(event) => onChange({ ...group, label: event.target.value, step: group.step ? { ...group.step, label: event.target.value } : group.step })} /></Control>
        <Control label="Description" htmlFor="group-description"><textarea id="group-description" className={controlClass} rows={3} maxLength={1000} value={group.description} onChange={(event) => onChange({ ...group, description: event.target.value })} /></Control>
        <Control label="Field columns" htmlFor="group-columns" hint="Sets the grid width of fields directly inside this page or container.">
          <select id="group-columns" className={controlClass} value={columnLayout} onChange={(event) => onChange(groupWithColumnLayout(group, Number(event.target.value) as 1 | 2 | 3))}>
            {columnLayout === 'custom' && <option value="custom" disabled>Custom widths</option>}
            <option value="1">1 column</option>
            <option value="2">2 columns</option>
            <option value="3">3 columns</option>
          </select>
        </Control>
        <p className="text-xs text-[var(--text-secondary)]">{isPage ? 'Pages define navigation steps and cannot repeat.' : 'Containers are optional HTML groups for related fields.'}</p>
        {!isPage && <RepeatSettings label="Repeat this Container" repeat={group.repeat} onChange={(repeat) => onChange({ ...group, repeat })} />}
    </div>
  );
}

function FieldInspector({ field, allFields, identityLocked, onChange }: { field: FieldDefinition; allFields: FieldDefinition[]; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const [tab, setTab] = useState<InspectorTab>('general');
  return (
    <div>
      <Tabs value={tab} onValueChange={(next) => setTab(next as InspectorTab)}>
        <SettingsTabs />
      <TabsContent value={tab} className="p-4">
        {tab === 'general' && <GeneralSettings field={field} identityLocked={identityLocked} onChange={onChange} />}
        {tab === 'display' && <DisplaySettings field={field} onChange={onChange} />}
        {tab === 'input' && <InputSettings field={field} onChange={onChange} />}
        {tab === 'suggestions' && <SuggestionSettings field={field} fields={allFields} onChange={onChange} />}
        {tab === 'conditions' && <ConditionSettings field={field} fields={allFields} onChange={onChange} />}
      </TabsContent>
      </Tabs>
    </div>
  );
}

function GeneralSettings({ field, identityLocked, onChange }: { field: FieldDefinition; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const supportsPlaceholder = !['checkbox', 'toggle', 'file', 'hidden'].includes(field.field_type);
  return <div className="space-y-4">
    <Control label="Field label" htmlFor="field-label"><Input id="field-label" value={field.general.label} maxLength={160} onChange={(event) => onChange({ ...field, general: { ...field.general, label: event.target.value } })} /></Control>
    <Control label="Field type" htmlFor="field-type" hint={identityLocked ? 'Defined by the base schema so stored values remain compatible.' : undefined}>
      <select id="field-type" className={controlClass} disabled={identityLocked} value={field.field_type} onChange={(event) => onChange(fieldWithType(field, event.target.value as FieldDefinition['field_type']))}>
        {fieldTypes.map((type) => <option key={type} value={type}>{humanize(type)}</option>)}
      </select>
    </Control>
    <Control label="Presentation" htmlFor="render-type"><select id="render-type" className={controlClass} value={field.general.render_type} onChange={(event) => onChange({ ...field, general: { ...field.general, render_type: event.target.value as FieldDefinition['general']['render_type'] } })}>{renderTypesForFieldType(field.field_type).map((renderType) => <option key={renderType} value={renderType}>{humanize(renderType)}</option>)}</select></Control>
    <Control label="Description" htmlFor="field-description"><textarea id="field-description" className={controlClass} rows={3} value={field.general.description} maxLength={1000} onChange={(event) => onChange({ ...field, general: { ...field.general, description: event.target.value } })} /></Control>
    {supportsPlaceholder && <Control label="Placeholder" htmlFor="field-placeholder"><Input id="field-placeholder" value={field.general.placeholder} maxLength={300} onChange={(event) => onChange({ ...field, general: { ...field.general, placeholder: event.target.value } })} /></Control>}
    <RepeatSettings label="Repeat this field" repeat={field.repeat} onChange={(repeat) => onChange({ ...field, repeat })} />
  </div>;
}

function RepeatSettings({ label, onChange, repeat }: { label: string; repeat: FieldDefinition['repeat']; onChange: (repeat: FieldDefinition['repeat']) => void }) {
  const enabled = repeat !== undefined;
  const value = repeat ?? { minimum_items: 1, initial_items: 1, maximum_items: 10 };
  return (
    <fieldset className="border-t border-[var(--border)] pt-4">
      <legend className="sr-only">Repeater</legend>
      <Check label={label} checked={enabled} onChange={(checked) => onChange(checked ? value : undefined)} />
      {enabled && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Control label="Minimum" htmlFor="repeat-minimum"><Input id="repeat-minimum" type="number" min={0} max={100} value={value.minimum_items} onChange={(event) => { const minimum = boundedInteger(event.target.value); onChange({ minimum_items: minimum, initial_items: Math.max(minimum, value.initial_items), maximum_items: Math.max(minimum, value.maximum_items) }); }} /></Control>
          <Control label="Initially shown" htmlFor="repeat-initial"><Input id="repeat-initial" type="number" min={value.minimum_items} max={value.maximum_items} value={value.initial_items} onChange={(event) => onChange({ ...value, initial_items: Math.max(value.minimum_items, Math.min(value.maximum_items, boundedInteger(event.target.value))) })} /></Control>
          <Control label="Maximum" htmlFor="repeat-maximum"><Input id="repeat-maximum" type="number" min={value.initial_items} max={100} value={value.maximum_items} onChange={(event) => onChange({ ...value, maximum_items: Math.max(value.initial_items, boundedInteger(event.target.value)) })} /></Control>
        </div>
      )}
    </fieldset>
  );
}

function boundedInteger(value: string): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.max(0, Math.min(100, parsed)) : 0;
}

function directFieldColumnLayout(group: FieldGroupDefinition): 'custom' | '1' | '2' | '3' {
  if (group.fields.length === 0 || group.fields.every((field) => field.general.width === 12)) return '1';
  if (group.fields.every((field) => field.general.width === 6)) return '2';
  if (group.fields.every((field) => field.general.width === 4)) return '3';
  return 'custom';
}

function groupWithColumnLayout(group: FieldGroupDefinition, columns: 1 | 2 | 3): FieldGroupDefinition {
  const width: FieldDefinition['general']['width'] = columns === 1 ? 12 : columns === 2 ? 6 : 4;
  return {
    ...group,
    fields: group.fields.map((field) => ({
      ...field,
      general: { ...field.general, width, break_before: false },
    })),
  };
}

function DisplaySettings({ field, onChange }: { field: FieldDefinition; onChange: (field: FieldDefinition) => void }) {
  const addAudienceRuleRef = useRef<HTMLButtonElement>(null);
  return <div className="space-y-4">
    <Control label="Description placement" htmlFor="description-placement"><select id="description-placement" className={controlClass} value={field.general.description_placement} onChange={(event) => onChange({ ...field, general: { ...field.general, description_placement: event.target.value as 'before' | 'after' } })}><option value="after">Below field</option><option value="before">Above field</option></select></Control>
    <Control label="Field size" htmlFor="field-size"><select id="field-size" className={controlClass} value={field.general.size} onChange={(event) => onChange({ ...field, general: { ...field.general, size: event.target.value as 'small' | 'medium' | 'large' } })}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></Control>
    <Control label="Grid width" htmlFor="field-width"><select id="field-width" className={controlClass} value={field.general.width} onChange={(event) => onChange({ ...field, general: { ...field.general, width: Number(event.target.value) as FieldDefinition['general']['width'] } })}>{[3, 4, 6, 8, 9, 12].map((width) => <option key={width} value={width}>{width}/12</option>)}</select></Control>
    <Check label="Hide field label" checked={field.general.label_visibility === 'hidden'} onChange={(checked) => onChange({ ...field, general: { ...field.general, label_visibility: checked ? 'hidden' : 'visible' } })} />
    <Check label="Start on a new row" checked={field.general.break_before} onChange={(checked) => onChange({ ...field, general: { ...field.general, break_before: checked } })} />
    <fieldset className="border-t border-[var(--border)] pt-4">
      <legend className="mb-2 text-[13px] font-semibold">Audience visibility</legend>
      <p className="text-xs text-[var(--text-secondary)]">Role, Member Type, and User Membership rules use the shared condition processor at render and access boundaries.</p>
      <Button ref={addAudienceRuleRef} type="button" size="sm" variant="outline" className="mt-3 rounded-[2px]" onClick={() => onChange({ ...field, visibility: [...field.visibility, { audience: 'role', values: [], access: 'editable' }] })}>Add audience rule</Button>
      {field.visibility.map((rule, index) => (
        <AudienceRuleEditor
          key={index}
          index={index}
          rule={rule}
          onAudienceChange={(audience) => onChange({
            ...field,
            visibility: audienceRulesWithType(field.visibility, index, audience),
          })}
          onAccessChange={(access) => onChange({
            ...field,
            visibility: field.visibility.map((item, itemIndex) => itemIndex === index ? { ...item, access } : item),
          })}
          onValuesChange={(values) => onChange({
            ...field,
            visibility: field.visibility.map((item, itemIndex) => itemIndex === index ? { ...item, values } : item),
          })}
          onRemove={() => {
            onChange({ ...field, visibility: audienceRulesWithout(field.visibility, index) });
            window.requestAnimationFrame(() => addAudienceRuleRef.current?.focus());
          }}
        />
      ))}
    </fieldset>
  </div>;
}

function AudienceRuleEditor({
  index,
  rule,
  onAudienceChange,
  onAccessChange,
  onValuesChange,
  onRemove,
}: {
  index: number;
  rule: FieldVisibilityRule;
  onAudienceChange: (audience: FieldVisibilityRule['audience']) => void;
  onAccessChange: (access: FieldVisibilityRule['access']) => void;
  onValuesChange: (values: string[]) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const ruleNumber = index + 1;
  const audienceId = `${id}-audience`;
  const accessId = `${id}-access`;
  const valuesId = `${id}-values`;
  const valuesHintId = `${id}-values-hint`;
  const canonicalValues = rule.values.join(', ');
  const [valuesText, setValuesText] = useState(canonicalValues);
  const lastEmittedCanonical = useRef(canonicalValues);

  useEffect(() => {
    if (canonicalValues !== lastEmittedCanonical.current) setValuesText(canonicalValues);
    lastEmittedCanonical.current = canonicalValues;
  }, [canonicalValues]);

  return (
    <fieldset className="mt-3 border border-[var(--border)] bg-[#f6f7f7] p-3">
      <legend className="px-1 text-xs font-semibold text-[var(--text-secondary)]">Audience rule {ruleNumber}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor={audienceId}>
          Audience
          <select
            id={audienceId}
            aria-label={`Audience for rule ${ruleNumber}`}
            className={audienceControlClass}
            value={rule.audience}
            onChange={(event) => onAudienceChange(event.target.value as FieldVisibilityRule['audience'])}
          >
            <option value="role">Role</option>
            <option value="member_type">Member Type</option>
            <option value="user_membership">User Membership</option>
          </select>
        </label>
        <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor={accessId}>
          Access
          <select
            id={accessId}
            aria-label={`Access for rule ${ruleNumber}`}
            className={audienceControlClass}
            value={rule.access}
            onChange={(event) => onAccessChange(event.target.value as FieldVisibilityRule['access'])}
          >
            <option value="editable">Editable</option>
            <option value="read_only">Read only</option>
            <option value="redacted">Redacted</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <label className="block text-xs font-medium text-[var(--text-secondary)] sm:col-span-2" htmlFor={valuesId}>
          Values
          <Input
             id={valuesId}
             aria-label={`Values for rule ${ruleNumber}`}
             aria-describedby={valuesHintId}
             className="mt-1 rounded-[2px]"
             value={valuesText}
             onChange={(event) => {
               const nextText = event.target.value;
               const nextValues = audienceValues(nextText);
               setValuesText(nextText);
               lastEmittedCanonical.current = nextValues.join(', ');
               onValuesChange(nextValues);
             }}
             onBlur={() => {
               const nextValues = audienceValues(valuesText);
               const nextCanonical = nextValues.join(', ');
               setValuesText(nextCanonical);
               lastEmittedCanonical.current = nextCanonical;
               onValuesChange(nextValues);
             }}
           />
          <span id={valuesHintId} className="mt-1 block text-[11px] font-normal text-[var(--text-muted)]">
            Separate multiple values with commas.
          </span>
        </label>
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="mt-2 rounded-[2px] px-2 text-red-700 hover:bg-red-50 hover:text-red-800"
        aria-label={`Remove audience rule ${ruleNumber}`}
        onClick={onRemove}
      >
        Remove audience rule
      </Button>
    </fieldset>
  );
}

function audienceRulesWithType(
  rules: readonly FieldVisibilityRule[],
  index: number,
  audience: FieldVisibilityRule['audience'],
): FieldVisibilityRule[] {
  return rules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, audience, values: [] } : rule);
}

function audienceRulesWithout(
  rules: readonly FieldVisibilityRule[],
  index: number,
): FieldVisibilityRule[] {
  return rules.filter((_, ruleIndex) => ruleIndex !== index);
}

function audienceValues(value: string): string[] {
  return [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))];
}

function InputSettings({ field, onChange }: { field: FieldDefinition; onChange: (field: FieldDefinition) => void }) {
  const setInput = (key: keyof FieldDefinition['input'], value: FieldDefinition['input'][typeof key]) => onChange({ ...field, input: { ...field.input, [key]: value } });
  const optionField = ['select', 'radio', 'checkbox'].includes(field.field_type);
  const supportsMask = ['text', 'email', 'phone', 'url', 'password'].includes(field.field_type);
  return <div className="space-y-3">
    <Check label="Required" checked={field.input.required} onChange={(value) => setInput('required', value)} />
    {supportsMask && <Control label="Input mask" htmlFor="input-mask"><Input id="input-mask" value={field.input.mask} maxLength={160} onChange={(event) => setInput('mask', event.target.value)} /></Control>}
    <Check label="Read only" checked={field.input.read_only} onChange={(value) => setInput('read_only', value)} />
    {supportsMask && <Check label="Password entry" checked={field.input.password} onChange={(value) => setInput('password', value)} />}
    <Control label="Edit lock" htmlFor="edit-lock"><select id="edit-lock" className={controlClass} value={field.input.edit_lock} onChange={(event) => setInput('edit_lock', event.target.value as FieldDefinition['input']['edit_lock'])}><option value="none">No lock</option><option value="after_first_save">Lock after first save</option><option value="timed">Timed lock</option></select></Control>
    {field.input.edit_lock === 'timed' && <Control label="Editable for" htmlFor="edit-lock-seconds" hint="Seconds after the first saved value."><Input id="edit-lock-seconds" type="number" min={60} max={31_536_000} value={field.input.edit_lock_seconds ?? 3600} onChange={(event) => setInput('edit_lock_seconds', Number(event.target.value))} /></Control>}
    <Check label="Redact stored value" checked={field.input.redact} onChange={(value) => setInput('redact', value)} />
    <Check label="Require moderation" checked={field.input.moderation} onChange={(value) => setInput('moderation', value)} />
    <Check label="Remove field from forms" checked={field.input.remove_field} onChange={(value) => setInput('remove_field', value)} />
    {optionField && <fieldset className="border-t border-[var(--border)] pt-4"><legend className="text-[13px] font-semibold">Options</legend><ValueSourceEditor value={field.options ?? { type: 'custom', entries: [] }} onChange={(options) => onChange({ ...field, options })} /></fieldset>}
    <fieldset className="border-t border-[var(--border)] pt-4"><legend className="text-[13px] font-semibold">Default value</legend><DefaultValueEditor value={field.default ?? { type: 'custom', value: '' }} onChange={(source) => onChange({ ...field, default: source })} /></fieldset>
  </div>;
}

function SuggestionSettings({ field, fields, onChange }: { field: FieldDefinition; fields: FieldDefinition[]; onChange: (field: FieldDefinition) => void }) {
  if (['toggle', 'file', 'hidden', 'password'].includes(field.field_type)) {
    return <p className="border border-dashed border-[var(--border-strong)] p-3 text-[13px] text-[var(--text-secondary)]">Suggestions do not apply to this field type.</p>;
  }
  const suggestions = field.suggestions ?? { enabled: false, mode: 'suggest' as const, source: { type: 'entries' as const, entries: [] }, mappings: [] };
  return <div className="space-y-4">
    <Check label="Enable suggestions" checked={suggestions.enabled} onChange={(enabled) => onChange({ ...field, suggestions: { ...suggestions, enabled } })} />
    {suggestions.enabled && <><Control label="Behavior" htmlFor="suggestion-mode"><select id="suggestion-mode" className={controlClass} value={suggestions.mode} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mode: event.target.value as 'suggest' | 'auto_fill' } })}><option value="suggest">Suggest values</option><option value="auto_fill">Auto-fill mapped fields</option></select></Control><ValueSourceEditor value={suggestions.source} onChange={(source) => onChange({ ...field, suggestions: { ...suggestions, source } })} />{suggestions.mode === 'auto_fill' && <div className="border-l-4 border-[#72aee6] bg-[#f0f6fc] px-3 py-2 text-xs text-[#1d2327]"><p>Auto-fill uses provider field mappings. Users can review populated values before saving.</p>{suggestions.mappings.map((mapping, index) => <div key={index} className="mt-2 grid grid-cols-2 gap-2"><Input aria-label="Provider field" placeholder="Provider field" value={mapping.source_field} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, source_field: event.target.value } : item) } })} /><select aria-label="Target field" className={controlClass} value={mapping.target_field_key} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, target_field_key: event.target.value } : item) } })}>{fields.filter((item) => item.key !== field.key).map((item) => <option key={item.key} value={item.key}>{item.general.label}</option>)}</select></div>)}<button type="button" className="mt-2 min-h-9 text-[#2271b1]" disabled={fields.length < 2} onClick={() => { const target = fields.find((item) => item.key !== field.key); if (target) onChange({ ...field, suggestions: { ...suggestions, mappings: [...suggestions.mappings, { source_field: '', target_field_key: target.key }] } }); }}>+ Add mapping</button></div>}</>}
  </div>;
}

function ConditionSettings({ field, fields, onChange }: { field: FieldDefinition; fields: FieldDefinition[]; onChange: (field: FieldDefinition) => void }) {
  const candidates = fields.filter((candidate) => candidate.key !== field.key);
  const addCondition = () => {
    const source = candidates[0];
    if (!source) return;
    const condition: FieldCondition = { key: `condition_${field.conditions.length + 1}`, match: 'all', rules: [{ field_key: source.key, operator: 'equals', value: '' }], impacts: [{ setting: 'display.visible', value: true }] };
    onChange({ ...field, conditions: [...field.conditions, condition] });
  };
  return <div>
    <div className="flex items-center justify-between"><div><h3 className="text-[13px] font-semibold">Conditional actions</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">Apply field settings when all or any rules match.</p></div><Button type="button" size="sm" variant="outline" className="rounded-[2px]" disabled={candidates.length === 0} onClick={addCondition}>Add condition</Button></div>
    {candidates.length === 0 && <p className="mt-4 border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--text-secondary)]">Add another field before creating a condition.</p>}
    {field.conditions.map((condition, index) => <ConditionEditor key={condition.key} condition={condition} fields={candidates} onChange={(next) => onChange({ ...field, conditions: field.conditions.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={() => onChange({ ...field, conditions: field.conditions.filter((_, itemIndex) => itemIndex !== index) })} />)}
  </div>;
}

function ConditionEditor({ condition, fields, onChange, onRemove }: { condition: FieldCondition; fields: FieldDefinition[]; onChange: (condition: FieldCondition) => void; onRemove: () => void }) {
  return <div className="mt-4 border border-[var(--border)] bg-[#f6f7f7] p-3">
    <div className="mb-3 flex items-center justify-between"><select aria-label="Rule matching" className={`${controlClass} w-auto`} value={condition.match} onChange={(event) => onChange({ ...condition, match: event.target.value as 'all' | 'any' })}><option value="all">Match all rules</option><option value="any">Match any rule</option></select><button type="button" className="min-h-9 px-2 text-xs text-red-700" onClick={onRemove}>Remove</button></div>
    <div className="space-y-2">{condition.rules.map((rule, index) => <RuleEditor key={`${condition.key}-rule-${index}`} rule={rule} fields={fields} onChange={(next) => onChange({ ...condition, rules: condition.rules.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={condition.rules.length > 1 ? () => onChange({ ...condition, rules: condition.rules.filter((_, itemIndex) => itemIndex !== index) }) : undefined} />)}</div>
    <button type="button" className="mt-2 min-h-9 text-xs text-[#2271b1]" onClick={() => onChange({ ...condition, rules: [...condition.rules, { field_key: fields[0]!.key, operator: 'equals', value: '' }] })}>+ Add rule</button>
    <div className="my-3 border-t border-[var(--border)]" />
    <div className="space-y-2">{condition.impacts.map((impact, index) => <ImpactEditor key={`${condition.key}-impact-${index}`} impact={impact} onChange={(next) => onChange({ ...condition, impacts: condition.impacts.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={condition.impacts.length > 1 ? () => onChange({ ...condition, impacts: condition.impacts.filter((_, itemIndex) => itemIndex !== index) }) : undefined} />)}</div>
    <button type="button" className="mt-2 min-h-9 text-xs text-[#2271b1]" onClick={() => onChange({ ...condition, impacts: [...condition.impacts, { setting: 'display.visible', value: true }] })}>+ Add action</button>
  </div>;
}

function RuleEditor({ rule, fields, onChange, onRemove }: { rule: FieldCondition['rules'][number]; fields: FieldDefinition[]; onChange: (rule: FieldCondition['rules'][number]) => void; onRemove?: () => void }) {
  return <div className="grid gap-2 border border-[var(--border)] bg-white p-2"><select aria-label="Source field" className={controlClass} value={rule.field_key} onChange={(event) => onChange({ ...rule, field_key: event.target.value })}>{fields.map((item) => <option key={item.key} value={item.key}>{item.general.label}</option>)}</select><select aria-label="Operator" className={controlClass} value={rule.operator} onChange={(event) => onChange({ ...rule, operator: event.target.value as ConditionOperator })}>{conditionOperators.map((operator) => <option key={operator} value={operator}>{humanize(operator)}</option>)}</select>{!['is_empty', 'is_not_empty'].includes(rule.operator) && <Input aria-label="Matching value" value={Array.isArray(rule.value) ? rule.value.join(', ') : String(rule.value ?? '')} onChange={(event) => onChange({ ...rule, value: parseConditionValue(rule.operator, event.target.value) })} />}{onRemove && <button type="button" className="min-h-9 justify-self-start text-xs text-red-700" onClick={onRemove}>Remove rule</button>}</div>;
}

function ImpactEditor({ impact, onChange, onRemove }: { impact: FieldCondition['impacts'][number]; onChange: (impact: FieldCondition['impacts'][number]) => void; onRemove?: () => void }) {
  return <div className="grid gap-2 border border-[var(--border)] bg-white p-2"><select aria-label="Setting to change" className={controlClass} value={impact.setting} onChange={(event) => onChange(defaultImpact(event.target.value as FieldSettingPath))}>{fieldSettingPaths.map((setting) => <option key={setting} value={setting}>{humanize(setting.replace('.', ' '))}</option>)}</select><Input aria-label="Setting value" value={String(impact.value ?? '')} onChange={(event) => onChange(impactWithValue(impact, event.target.value))} />{onRemove && <button type="button" className="min-h-9 justify-self-start text-xs text-red-700" onClick={onRemove}>Remove action</button>}</div>;
}

function ValueSourceEditor({ value, onChange, compact = false }: { value: FieldSource; onChange: (source: FieldSource) => void; compact?: boolean }) {
  const prefix = compact ? 'default-source' : 'value-source';
  return <div className="mt-3 space-y-3"><Control label="Source" htmlFor={`${prefix}-type`}><select id={`${prefix}-type`} className={controlClass} value={value.type} onChange={(event) => onChange({ type: event.target.value as FieldSourceKind })}>{(['custom', 'entries', 'query', 'database', 'delegate'] as const).map((type) => <option key={type} value={type}>{humanize(type)}</option>)}</select></Control>{value.type === 'entries' || (value.type === 'custom' && !compact) ? <Control label="Entries" htmlFor={`${prefix}-entries`} hint="One value and label per line, separated by |."><textarea id={`${prefix}-entries`} className={controlClass} rows={compact ? 2 : 4} value={(value.entries ?? []).map((entry) => `${entry.value}|${entry.label}`).join('\n')} onChange={(event) => onChange({ ...value, entries: event.target.value.split('\n').filter(Boolean).map((line) => { const [entryValue = '', label = entryValue] = line.split('|'); return { value: entryValue.trim(), label: label.trim() }; }) })} /></Control> : value.type === 'delegate' ? <Control label="Delegate field" htmlFor={`${prefix}-delegate-field`}><Input id={`${prefix}-delegate-field`} value={value.delegate_field_key ?? ''} onChange={(event) => onChange({ ...value, delegate_field_key: event.target.value })} /></Control> : value.type === 'query' || value.type === 'database' ? <QuerySourceEditor value={value} onChange={onChange} prefix={prefix} /> : null}</div>;
}

function DefaultValueEditor({ value, onChange }: { value: NonNullable<FieldDefinition['default']>; onChange: (source: NonNullable<FieldDefinition['default']>) => void }) {
  return <div><ValueSourceEditor value={value} compact onChange={(source) => onChange({ ...source, value: source.type === 'custom' ? value.value : undefined })} />{value.type === 'custom' && <Control label="Value" htmlFor="default-source-value"><Input id="default-source-value" value={Array.isArray(value.value) ? value.value.join(', ') : String(value.value ?? '')} onChange={(event) => onChange({ ...value, value: parseImpactValue(event.target.value) })} /></Control>}</div>;
}

function QuerySourceEditor({ value, onChange, prefix }: { value: FieldSource; onChange: (source: FieldSource) => void; prefix: string }) {
  const query = value.query ?? { resource: '', label_field: 'label', value_field: 'value', limit: 20 };
  const updateQuery = (next: typeof query) => onChange({ ...value, query: next });
  return <div className="space-y-3 border border-[var(--border)] bg-[#f6f7f7] p-3">
    <Control label="Approved provider" htmlFor={`${prefix}-provider`} hint="Providers are registered by core or a package; raw database access is never accepted here."><Input id={`${prefix}-provider`} value={value.provider_key ?? ''} onChange={(event) => onChange({ ...value, provider_key: event.target.value })} /></Control>
    <Control label="Resource" htmlFor={`${prefix}-resource`}><Input id={`${prefix}-resource`} value={query.resource} maxLength={160} onChange={(event) => updateQuery({ ...query, resource: event.target.value })} /></Control>
    <div className="grid grid-cols-2 gap-2"><Control label="Label field" htmlFor={`${prefix}-label-field`}><Input id={`${prefix}-label-field`} value={query.label_field} maxLength={100} onChange={(event) => updateQuery({ ...query, label_field: event.target.value })} /></Control><Control label="Value field" htmlFor={`${prefix}-value-field`}><Input id={`${prefix}-value-field`} value={query.value_field} maxLength={100} onChange={(event) => updateQuery({ ...query, value_field: event.target.value })} /></Control></div>
    <div className="grid grid-cols-2 gap-2"><Control label="Match field" htmlFor={`${prefix}-search-field`}><Input id={`${prefix}-search-field`} value={query.search_field ?? ''} maxLength={100} onChange={(event) => updateQuery({ ...query, search_field: event.target.value })} /></Control><Control label="Result limit" htmlFor={`${prefix}-limit`}><Input id={`${prefix}-limit`} type="number" min={1} max={100} value={query.limit ?? 20} onChange={(event) => updateQuery({ ...query, limit: Number(event.target.value) })} /></Control></div>
    <Control label="Order by" htmlFor={`${prefix}-order`}><div className="grid grid-cols-[1fr_100px] gap-2"><Input id={`${prefix}-order`} value={query.order?.field ?? ''} maxLength={100} onChange={(event) => updateQuery({ ...query, order: { field: event.target.value, direction: query.order?.direction ?? 'asc' } })} /><select aria-label="Order direction" className={controlClass} value={query.order?.direction ?? 'asc'} onChange={(event) => updateQuery({ ...query, order: { field: query.order?.field ?? '', direction: event.target.value as 'asc' | 'desc' } })}><option value="asc">Ascending</option><option value="desc">Descending</option></select></div></Control>
    <Button type="button" size="sm" variant="outline" className="rounded-[2px]" onClick={() => updateQuery({ ...query, filters: [...(query.filters ?? []), { field: '', operator: 'equals', value: '' }] })}>Add query filter</Button>
    {query.filters?.map((filter, index) => <div key={index} className="grid gap-2 border border-[var(--border)] bg-white p-2"><Input aria-label="Filter field" value={filter.field} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, field: event.target.value } : item) })} /><select aria-label="Filter operator" className={controlClass} value={filter.operator} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, operator: event.target.value as ConditionOperator } : item) })}>{conditionOperators.map((operator) => <option key={operator} value={operator}>{humanize(operator)}</option>)}</select><Input aria-label="Filter value" value={String(filter.value ?? '')} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, value: parseConditionValue(item.operator, event.target.value) } : item) })} /></div>)}
  </div>;
}

function SettingsTabs() {
  return (
    <TabsList aria-label="Field settings">
      {tabs.map((item) => <TabsTrigger key={item.key} value={item.key}>{item.label}</TabsTrigger>)}
    </TabsList>
  );
}

function Control({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return <div><label htmlFor={htmlFor} className="mb-1 block text-[13px] font-semibold">{label}</label>{children}{hint && <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{hint}</p>}</div>;
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="flex min-h-10 items-center gap-2 text-[13px]"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /> {label}</label>;
}

function IconButton({ label, danger = false, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactElement<{ className?: string }> }) {
  return <button type="button" aria-label={label} title={label} className={`grid h-9 w-9 place-items-center border border-[var(--border-strong)] bg-white ${danger ? 'ml-auto text-red-700' : 'text-[#2271b1]'}`} onClick={onClick}>{children}</button>;
}

const controlClass = 'min-h-10 w-full rounded-[2px] border border-[var(--border-strong)] bg-white px-2 text-[13px] focus:border-[#2271b1] focus:outline-none focus:ring-1 focus:ring-[#2271b1] disabled:bg-[#f0f0f1] disabled:text-[#646970]';
const audienceControlClass = 'mt-1 min-h-11 w-full rounded-[2px] border border-[var(--border-strong)] bg-white px-2 text-[13px] focus:border-[#2271b1] focus:outline-none focus:ring-1 focus:ring-[#2271b1] disabled:bg-[#f0f0f1] disabled:text-[#646970] sm:min-h-10';

function previewLabel(field: FieldDefinition): string {
  if (field.field_type === 'select') return 'Select an option';
  if (field.field_type === 'textarea') return 'Long text';
  if (field.field_type === 'checkbox') return 'Choice options';
  if (field.input.read_only) return 'Read-only value';
  return humanize(field.field_type);
}

function humanize(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/gu, (character) => character.toUpperCase());
}

function defaultImpact(setting: FieldSettingPath): FieldConditionImpact {
  switch (setting) {
    case 'general.label': return { setting, value: '' };
    case 'general.render_type': return { setting, value: 'text_input' };
    case 'general.description': return { setting, value: '' };
    case 'general.placeholder': return { setting, value: '' };
    case 'general.description_placement': return { setting, value: 'after' };
    case 'general.size': return { setting, value: 'medium' };
    case 'general.label_visibility': return { setting, value: 'visible' };
    case 'general.width': return { setting, value: 12 };
    case 'general.break_before': return { setting, value: false };
    case 'input.required': return { setting, value: false };
    case 'input.mask': return { setting, value: '' };
    case 'input.read_only': return { setting, value: false };
    case 'input.password': return { setting, value: false };
    case 'input.edit_lock': return { setting, value: 'none' };
    case 'input.edit_lock_seconds': return { setting, value: null };
    case 'input.redact': return { setting, value: false };
    case 'input.moderation': return { setting, value: false };
    case 'input.remove_field': return { setting, value: false };
    case 'display.visible': return { setting, value: true };
    case 'display.value': return { setting, value: '' };
  }
}

function impactWithValue(impact: FieldConditionImpact, rawValue: string): FieldConditionImpact {
  switch (impact.setting) {
    case 'general.label': return { setting: impact.setting, value: rawValue };
    case 'general.render_type': return { setting: impact.setting, value: fieldRenderTypes.find((value) => value === rawValue) ?? impact.value };
    case 'general.description': return { setting: impact.setting, value: rawValue };
    case 'general.placeholder': return { setting: impact.setting, value: rawValue };
    case 'general.description_placement': return { setting: impact.setting, value: (['before', 'after'] as const).find((value) => value === rawValue) ?? impact.value };
    case 'general.size': return { setting: impact.setting, value: (['small', 'medium', 'large'] as const).find((value) => value === rawValue) ?? impact.value };
    case 'general.label_visibility': return { setting: impact.setting, value: (['visible', 'hidden'] as const).find((value) => value === rawValue) ?? impact.value };
    case 'general.width': return { setting: impact.setting, value: ([3, 4, 6, 8, 9, 12] as const).find((value) => value === Number(rawValue)) ?? impact.value };
    case 'general.break_before': return { setting: impact.setting, value: rawValue === 'true' };
    case 'input.required': return { setting: impact.setting, value: rawValue === 'true' };
    case 'input.mask': return { setting: impact.setting, value: rawValue };
    case 'input.read_only': return { setting: impact.setting, value: rawValue === 'true' };
    case 'input.password': return { setting: impact.setting, value: rawValue === 'true' };
    case 'input.edit_lock': return { setting: impact.setting, value: (['none', 'after_first_save', 'timed'] as const).find((value) => value === rawValue) ?? impact.value };
    case 'input.edit_lock_seconds': {
      if (rawValue.trim() === '') return { setting: impact.setting, value: null };
      const seconds = Number(rawValue);
      return { setting: impact.setting, value: Number.isFinite(seconds) ? seconds : impact.value };
    }
    case 'input.redact': return { setting: impact.setting, value: rawValue === 'true' };
    case 'input.moderation': return { setting: impact.setting, value: rawValue === 'true' };
    case 'input.remove_field': return { setting: impact.setting, value: rawValue === 'true' };
    case 'display.visible': return { setting: impact.setting, value: rawValue === 'true' };
    case 'display.value': return { setting: impact.setting, value: parseImpactValue(rawValue) };
  }
}

function parseImpactValue(value: string): FieldValue {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(value)) return Number(value);
  return value;
}

function parseConditionValue(operator: ConditionOperator, value: string): FieldValue {
  if (operator === 'in' || operator === 'not_in') {
    return value.split(',').map((item) => parseScalarValue(item.trim())).filter((item) => item !== '');
  }
  return parseImpactValue(value);
}

function parseScalarValue(value: string): FieldScalarValue {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(value)) return Number(value);
  return value;
}
