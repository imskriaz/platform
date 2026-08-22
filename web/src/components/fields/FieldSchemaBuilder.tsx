'use client';

import {
  conditionOperators,
  fieldSettingPaths,
  fieldRenderTypes,
  fieldTypes,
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
  type FieldValue,
} from '@alumnicommons/field-engine';
import { Button, Input } from '@alumnicommons/ui';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addField,
  addChildGroup,
  addGroup,
  findField,
  findGroup,
  flattenFields,
  moveSelection,
  removeSelection,
  storageKindForFieldType,
  type FieldSelection,
  updateField,
  updateGroup,
} from './fieldBuilderModel';

type InspectorTab = 'general' | 'display' | 'input' | 'suggestions' | 'conditions';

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
  const selectedGroup = selection?.kind === 'group' ? findGroup(definition, selection.key) : undefined;
  const selectedField = selection?.kind === 'field' ? findField(definition, selection.key) : undefined;
  const allFields = useMemo(() => flattenFields(definition.groups), [definition.groups]);

  useEffect(() => {
    if (selection?.kind === 'group' && !selectedGroup) setSelection(firstSelection);
    if (selection?.kind === 'field' && !selectedField) setSelection(firstSelection);
  }, [firstSelection, selectedField, selectedGroup, selection]);

  const createSection = () => {
    const next = addGroup(definition);
    const group = next.groups.at(-1);
    onChange(next);
    if (group) setSelection({ kind: 'group', key: group.key });
  };

  const createFieldIn = (groupKey: string) => {
    const result = addField(definition, groupKey);
    onChange(result.schema);
    setSelection({ kind: 'field', key: result.fieldKey });
  };

  return (
    <div className="grid min-h-[620px] border border-[var(--border-strong)] bg-white lg:grid-cols-[230px_minmax(320px,1fr)_minmax(360px,430px)]">
      <aside className="border-b border-[var(--border)] bg-[#f6f7f7] lg:border-b-0 lg:border-r" aria-label={`${schemaLabel} field outline`}>
        <div className="flex min-h-12 items-center justify-between border-b border-[var(--border)] px-3">
          <h2 className="text-[13px] font-semibold">{schemaLabel} layout</h2>
          {mode === 'definition' && (
            <Button type="button" size="sm" variant="ghost" className="h-9 rounded-[2px] px-2" onClick={createSection}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Section
            </Button>
          )}
        </div>
        {definition.groups.length === 0 ? (
          <div className="p-4 text-[13px] text-[var(--text-secondary)]">
            <p>No {schemaLabel.toLocaleLowerCase()} sections yet.</p>
            {mode === 'definition' && <Button type="button" size="sm" className="mt-3 rounded-[2px]" onClick={createSection}>Add first section</Button>}
          </div>
        ) : (
          <ol className="p-2">
            {definition.groups.map((group) => (
              <OutlineGroup
                key={group.key}
                group={group}
                selection={selection}
                onSelect={setSelection}
                onAddField={mode === 'definition' ? createFieldIn : undefined}
              />
            ))}
          </ol>
        )}
      </aside>

      <section className="min-w-0 border-b border-[var(--border)] lg:border-b-0 lg:border-r" aria-label="Field preview">
        <div className="flex min-h-12 items-center justify-between border-b border-[var(--border)] px-4">
          <div>
            <h2 className="text-[13px] font-semibold">Form preview</h2>
            <p className="text-xs text-[var(--text-secondary)]">Select a field to configure it.</p>
          </div>
        </div>
        <div className="max-w-3xl p-4 sm:p-5">
          {definition.groups.map((group) => (
            <PreviewGroup key={group.key} group={group} selection={selection} onSelect={setSelection} />
          ))}
          {definition.groups.length === 0 && <div className="grid min-h-52 place-items-center border border-dashed border-[var(--border-strong)] text-sm text-[var(--text-secondary)]">Add a section to start this {schemaLabel.toLocaleLowerCase()}.</div>}
        </div>
      </section>

      <aside className="min-w-0" aria-label="Selected field settings">
        {selectedField ? (
          <FieldInspector
            field={selectedField}
            allFields={allFields}
            identityLocked={mode === 'override'}
            onChange={(field) => onChange(updateField(definition, selectedField.key, () => field))}
          />
        ) : selectedGroup ? (
          <GroupInspector
            group={selectedGroup}
            identityLocked={mode === 'override'}
            onChange={(group) => onChange(updateGroup(definition, selectedGroup.key, () => group))}
            onAddGroup={mode === 'definition' ? () => {
              const result = addChildGroup(definition, selectedGroup.key);
              onChange(result.schema);
              setSelection({ kind: 'group', key: result.groupKey });
            } : undefined}
          />
        ) : (
          <div className="p-5 text-sm text-[var(--text-secondary)]">Select a section or field to view its settings.</div>
        )}
        {selection && mode === 'definition' && (
          <div className="flex items-center gap-1 border-t border-[var(--border)] p-3">
            <IconButton label="Move up" onClick={() => onChange(moveSelection(definition, selection, -1))}><ChevronUp /></IconButton>
            <IconButton label="Move down" onClick={() => onChange(moveSelection(definition, selection, 1))}><ChevronDown /></IconButton>
            <IconButton label="Remove" danger onClick={() => { onChange(removeSelection(definition, selection)); setSelection(undefined); }}><Trash2 /></IconButton>
          </div>
        )}
      </aside>
    </div>
  );
}

function OutlineGroup({ group, selection, onSelect, onAddField }: {
  group: FieldGroupDefinition;
  selection?: FieldSelection;
  onSelect: (selection: FieldSelection) => void;
  onAddField?: (groupKey: string) => void;
}) {
  return (
    <li className="mb-2 overflow-hidden border border-[var(--border)] bg-white">
      <button type="button" className={`flex min-h-10 w-full items-center px-3 text-left text-[13px] font-semibold ${selection?.kind === 'group' && selection.key === group.key ? 'border-l-4 border-[#2271b1] bg-[#f0f6fc] pl-2' : ''}`} onClick={() => onSelect({ kind: 'group', key: group.key })}>
        {group.label || 'Untitled section'}
      </button>
      <ol className="border-t border-[var(--border)]">
        {group.fields.map((field) => (
          <li key={field.key}>
            <button type="button" className={`min-h-10 w-full border-b border-[var(--border)] px-4 text-left text-[13px] last:border-b-0 ${selection?.kind === 'field' && selection.key === field.key ? 'border-l-4 border-l-[#2271b1] bg-[#f0f6fc] pl-3 text-[#135e96]' : 'hover:bg-[#f6f7f7]'}`} onClick={() => onSelect({ kind: 'field', key: field.key })}>
              {field.general.label || 'Untitled field'}
              {field.input.required && <span className="ml-1 text-red-700" aria-label="required">*</span>}
            </button>
          </li>
        ))}
        {onAddField && (
          <li><button type="button" className="min-h-10 w-full px-3 text-left text-[13px] text-[#2271b1] hover:bg-[#f0f6fc]" onClick={() => onAddField(group.key)}>+ Add field</button></li>
        )}
        {group.groups.map((child) => (
          <li key={child.key} className="border-t border-[var(--border)] pl-2">
            <OutlineGroup group={child} selection={selection} onSelect={onSelect} onAddField={onAddField} />
          </li>
        ))}
      </ol>
    </li>
  );
}

function PreviewGroup({ group, selection, onSelect }: { group: FieldGroupDefinition; selection?: FieldSelection; onSelect: (selection: FieldSelection) => void }) {
  return (
    <section className={`mb-4 border p-4 ${selection?.kind === 'group' && selection.key === group.key ? 'border-[#2271b1] ring-1 ring-[#2271b1]' : 'border-[var(--border)]'}`} onClick={() => onSelect({ kind: 'group', key: group.key })}>
      {group.step && <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#2271b1]">Step {group.step.sort_order + 1}: {group.step.label}</p>}
      <h3 className="text-base font-semibold">{group.label || 'Untitled section'}</h3>
      {group.description && <p className="mt-1 text-[13px] text-[var(--text-secondary)]">{group.description}</p>}
      <div className="mt-4 grid grid-cols-12 gap-3">
        {group.fields.filter((field) => !field.input.remove_field).map((field) => (
          <button
            type="button"
            key={field.key}
            className={`col-span-12 min-w-0 rounded-[2px] border p-3 text-left sm:col-span-[var(--field-span)] ${selection?.kind === 'field' && selection.key === field.key ? 'border-[#2271b1] ring-1 ring-[#2271b1]' : 'border-[var(--border)] hover:border-[#8c8f94]'}`}
            style={{ '--field-span': field.general.width } as React.CSSProperties}
            onClick={(event) => { event.stopPropagation(); onSelect({ kind: 'field', key: field.key }); }}
          >
            {field.general.label_visibility === 'visible' && <span className="mb-1 block text-[13px] font-semibold">{field.general.label}{field.input.required && <span className="ml-1 text-red-700">*</span>}</span>}
            <span className="block min-h-9 border border-[var(--border-strong)] bg-[#f6f7f7] px-2 py-2 text-[13px] text-[var(--text-secondary)]">{field.general.placeholder || previewLabel(field)}</span>
            {field.general.description && <span className="mt-1 block text-xs text-[var(--text-secondary)]">{field.general.description}</span>}
          </button>
        ))}
      </div>
      {group.groups.length > 0 && <div className="mt-4 border-l-2 border-[var(--border)] pl-3">{group.groups.map((child) => <PreviewGroup key={child.key} group={child} selection={selection} onSelect={onSelect} />)}</div>}
    </section>
  );
}

function GroupInspector({ group, identityLocked, onChange, onAddGroup }: { group: FieldGroupDefinition; identityLocked: boolean; onChange: (group: FieldGroupDefinition) => void; onAddGroup?: () => void }) {
  if (identityLocked) {
    return <div><InspectorHeader title={group.label} detail="Base definition" /><div className="p-4 text-[13px] leading-6 text-[var(--text-secondary)]">Sections and steps come from the base definition. Select a field to set wording, display, input, suggestion, or condition overrides.</div></div>;
  }
  return (
    <div>
      <InspectorHeader title="Section settings" detail={identityLocked ? 'Override' : 'Definition'} />
      <div className="space-y-4 p-4">
        <Control label="Section label" htmlFor="group-label"><Input id="group-label" value={group.label} maxLength={160} onChange={(event) => onChange({ ...group, label: event.target.value })} /></Control>
        <Control label="Description" htmlFor="group-description"><textarea id="group-description" className={controlClass} rows={3} maxLength={1000} value={group.description} onChange={(event) => onChange({ ...group, description: event.target.value })} /></Control>
        <label className="flex min-h-10 items-center gap-2 text-[13px]"><input type="checkbox" checked={Boolean(group.step)} onChange={(event) => onChange({ ...group, step: event.target.checked ? { key: `${group.key}_step`, label: group.label, sort_order: group.sort_order } : undefined })} /> Starts a new step</label>
        {group.step && <Control label="Step label" htmlFor="step-label"><Input id="step-label" value={group.step.label} maxLength={160} onChange={(event) => onChange({ ...group, step: { ...group.step!, label: event.target.value } })} /></Control>}
        {onAddGroup && <Button type="button" size="sm" variant="outline" className="rounded-[2px]" onClick={onAddGroup}>Add nested group</Button>}
      </div>
    </div>
  );
}

function FieldInspector({ field, allFields, identityLocked, onChange }: { field: FieldDefinition; allFields: FieldDefinition[]; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const [tab, setTab] = useState<InspectorTab>('general');
  return (
    <div>
      <InspectorHeader title={field.general.label || 'Untitled field'} detail={identityLocked ? 'Override' : 'Field settings'} />
      <SettingsTabs selected={tab} onSelect={setTab} />
      <div id={`field-tabpanel-${tab}`} role="tabpanel" aria-labelledby={`field-tab-${tab}`} className="p-4">
        {tab === 'general' && <GeneralSettings field={field} identityLocked={identityLocked} onChange={onChange} />}
        {tab === 'display' && <DisplaySettings field={field} onChange={onChange} />}
        {tab === 'input' && <InputSettings field={field} onChange={onChange} />}
        {tab === 'suggestions' && <SuggestionSettings field={field} fields={allFields} onChange={onChange} />}
        {tab === 'conditions' && <ConditionSettings field={field} fields={allFields} onChange={onChange} />}
      </div>
    </div>
  );
}

function GeneralSettings({ field, identityLocked, onChange }: { field: FieldDefinition; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const supportsPlaceholder = !['checkbox', 'toggle', 'file', 'hidden'].includes(field.field_type);
  return <div className="space-y-4">
    <Control label="Field label" htmlFor="field-label"><Input id="field-label" value={field.general.label} maxLength={160} onChange={(event) => onChange({ ...field, general: { ...field.general, label: event.target.value } })} /></Control>
    <Control label="Field type" htmlFor="field-type" hint={identityLocked ? 'Defined by the base schema so stored values remain compatible.' : undefined}>
      <select id="field-type" className={controlClass} disabled={identityLocked} value={field.field_type} onChange={(event) => { const fieldType = event.target.value as FieldDefinition['field_type']; onChange({ ...field, field_type: fieldType, value_kind: storageKindForFieldType(fieldType) }); }}>
        {fieldTypes.map((type) => <option key={type} value={type}>{humanize(type)}</option>)}
      </select>
    </Control>
    <Control label="Render type" htmlFor="render-type"><select id="render-type" className={controlClass} value={field.general.render_type} onChange={(event) => onChange({ ...field, general: { ...field.general, render_type: event.target.value as FieldDefinition['general']['render_type'] } })}>{fieldRenderTypes.map((renderType) => <option key={renderType} value={renderType}>{humanize(renderType)}</option>)}</select></Control>
    <Control label="Description" htmlFor="field-description"><textarea id="field-description" className={controlClass} rows={3} value={field.general.description} maxLength={1000} onChange={(event) => onChange({ ...field, general: { ...field.general, description: event.target.value } })} /></Control>
    {supportsPlaceholder && <Control label="Placeholder" htmlFor="field-placeholder"><Input id="field-placeholder" value={field.general.placeholder} maxLength={300} onChange={(event) => onChange({ ...field, general: { ...field.general, placeholder: event.target.value } })} /></Control>}
  </div>;
}

function DisplaySettings({ field, onChange }: { field: FieldDefinition; onChange: (field: FieldDefinition) => void }) {
  return <div className="space-y-4">
    <Control label="Description placement" htmlFor="description-placement"><select id="description-placement" className={controlClass} value={field.general.description_placement} onChange={(event) => onChange({ ...field, general: { ...field.general, description_placement: event.target.value as 'before' | 'after' } })}><option value="after">Below field</option><option value="before">Above field</option></select></Control>
    <Control label="Field size" htmlFor="field-size"><select id="field-size" className={controlClass} value={field.general.size} onChange={(event) => onChange({ ...field, general: { ...field.general, size: event.target.value as 'small' | 'medium' | 'large' } })}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></Control>
    <Control label="Width" htmlFor="field-width"><select id="field-width" className={controlClass} value={field.general.width} onChange={(event) => onChange({ ...field, general: { ...field.general, width: Number(event.target.value) as FieldDefinition['general']['width'] } })}>{[3, 4, 6, 8, 9, 12].map((width) => <option key={width} value={width}>{width}/12</option>)}</select></Control>
    <Check label="Hide field label" checked={field.general.label_visibility === 'hidden'} onChange={(checked) => onChange({ ...field, general: { ...field.general, label_visibility: checked ? 'hidden' : 'visible' } })} />
    <Check label="Start on a new row" checked={field.general.break_before} onChange={(checked) => onChange({ ...field, general: { ...field.general, break_before: checked } })} />
    <fieldset className="border-t border-[var(--border)] pt-4"><legend className="mb-2 text-[13px] font-semibold">Role and membership visibility</legend><p className="text-xs text-[var(--text-secondary)]">Audience rules are evaluated with the same condition processor at render and access boundaries.</p><Button type="button" size="sm" variant="outline" className="mt-3 rounded-[2px]" onClick={() => onChange({ ...field, visibility: [...field.visibility, { audience: 'role', values: [], access: 'editable' }] })}>Add audience rule</Button>{field.visibility.map((rule, index) => <div key={index} className="mt-2 grid grid-cols-2 gap-2 border border-[var(--border)] p-2"><select className={controlClass} value={rule.audience} onChange={(event) => onChange({ ...field, visibility: field.visibility.map((item, itemIndex) => itemIndex === index ? { ...item, audience: event.target.value as 'role' | 'membership' } : item) })}><option value="role">Role</option><option value="membership">Membership</option></select><select className={controlClass} value={rule.access} onChange={(event) => onChange({ ...field, visibility: field.visibility.map((item, itemIndex) => itemIndex === index ? { ...item, access: event.target.value as typeof item.access } : item) })}><option value="editable">Editable</option><option value="read_only">Read only</option><option value="redacted">Redacted</option><option value="hidden">Hidden</option></select><Input className="col-span-2" placeholder="Values, separated by commas" value={rule.values.join(', ')} onChange={(event) => onChange({ ...field, visibility: field.visibility.map((item, itemIndex) => itemIndex === index ? { ...item, values: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) } : item) })} /></div>)}</fieldset>
  </div>;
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

function SettingsTabs({ selected, onSelect }: { selected: InspectorTab; onSelect: (tab: InspectorTab) => void }) {
  const references = useRef<Array<HTMLButtonElement | null>>([]);
  const moveFocus = (current: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
    let next: number | undefined;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    const tab = tabs[next];
    if (tab) onSelect(tab.key);
    references.current[next]?.focus();
  };
  return <div role="tablist" aria-label="Field settings" className="flex overflow-x-auto border-b border-[var(--border)] bg-[#f6f7f7]">{tabs.map((item, index) => <button key={item.key} ref={(element) => { references.current[index] = element; }} id={`field-tab-${item.key}`} role="tab" aria-selected={selected === item.key} aria-controls={`field-tabpanel-${item.key}`} tabIndex={selected === item.key ? 0 : -1} className={`min-h-10 shrink-0 border-r border-[var(--border)] px-3 text-xs font-medium ${selected === item.key ? 'bg-white text-[#135e96]' : 'text-[var(--text-secondary)] hover:bg-white'}`} onClick={() => onSelect(item.key)} onKeyDown={(event) => moveFocus(index, event)}>{item.label}</button>)}</div>;
}

function InspectorHeader({ title, detail }: { title: string; detail: string }) {
  return <div className="flex min-h-12 items-center justify-between border-b border-[var(--border)] px-4"><h2 className="truncate text-[13px] font-semibold">{title}</h2><span className="ml-2 shrink-0 text-xs text-[var(--text-secondary)]">{detail}</span></div>;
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
