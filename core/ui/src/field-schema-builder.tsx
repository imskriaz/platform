'use client';

import * as React from 'react';
import { FieldTranslationContext, useFieldTranslation } from './field-translation';
import { parseFieldSourceFilterValue } from './field-source-model.ts';
import { createDialogFocusHandlers } from './dialog-focus';

import {
  compareNumericValues,
  conditionOperators,
  fieldSettingPaths,
  fieldRenderTypes,
  fieldTypes,
  fieldSubmissionLimits,
  fieldSchemaLimits,
  validateFieldSchemaDefinition,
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
  type FieldSubmissionOptions,
} from '@platform/field';
import { Button, IconButton as ThemeIconButton, TextField, TextArea as Textarea, Checkbox, RadioGroup, Switch, Select, Theme, Dialog as ThemeDialog, Tabs as ThemeTabs, Box, Flex, Text, Card } from '@radix-ui/themes';

const Input = TextField.Root;
const Dialog = ThemeDialog.Root;
const DialogContent = ThemeDialog.Content;
const DialogTitle = ThemeDialog.Title;
const DialogDescription = ThemeDialog.Description;
const DialogHeader = Box;
const DialogBody = Box;
const DialogFooter = Flex;
const Tabs = ThemeTabs.Root;
const TabsList = ThemeTabs.List;
const TabsTrigger = ThemeTabs.Trigger;
const TabsContent = ThemeTabs.Content;
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  BadgeDollarSign,
  Calculator,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  CircleDot,
  Clock3,
  Copy,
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
  MoveHorizontal,
  PenTool,
  Percent,
  Phone,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  TextCursorInput,
  ToggleLeft,
  Trash2,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { fieldMoveTargets, initialFieldMoveTarget, moveSelectionToPosition, nextFieldMoveTarget, type FieldMoveTarget } from './field-builder-move';
import {
  addFieldPreset,
  addContainer,
  addPage,
  duplicateField,
  findField,
  findGroup,
  fieldWithType,
  flattenFields,
  flattenGroups,
  groupParentKey,
  insertionGroupKey,
  moveFieldToGroup,
  moveGroupToParent,
  removeSelection,
  fieldWidths,
  fieldWidthAfterDrag,
  type FieldPreset,
  type FieldSelection,
  updateField,
  updateGroup,
} from '@platform/field';

type InspectorTab = 'general' | 'display' | 'input' | 'populate' | 'suggestions' | 'conditions';
type SettingsDraft =
  | { kind: 'field'; value: FieldDefinition }
  | { kind: 'group'; value: FieldGroupDefinition };

type PaletteField = { key: string; type: FieldType; label: string; icon: LucideIcon; preset?: FieldPreset; available?: boolean };
type PaletteCategory = { key: string; label: string; fields: readonly PaletteField[] };

export const FIELD_PALETTE_DRAG_TYPE = 'application/x-platform-form-field';
export const FIELD_CARD_DRAG_TYPE = 'application/x-platform-form-field-key';
export const FIELD_GROUP_DRAG_TYPE = 'application/x-platform-form-group-key';

export function readFieldPaletteDrag(data: DataTransfer, capabilities?: FieldSubmissionOptions['capabilities']): PaletteField | undefined {
  const raw = data.getData(FIELD_PALETTE_DRAG_TYPE);
  const fields = fieldPalette.flatMap((category) => category.fields).filter((field) => paletteFieldAvailable(field, capabilities));
  if (!raw || raw.length > Math.max(...fields.map((field) => field.key.length))) return undefined;
  return fields.find((field) => field.key === raw);
}

function paletteFieldAvailable(field: PaletteField, capabilities?: FieldSubmissionOptions['capabilities']): boolean {
  return field.available !== false || field.key === 'file-upload' && capabilities?.files === true;
}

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
      { key: 'password', type: 'password', label: 'Password', icon: LockKeyhole, available: false },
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
      { key: 'searchable-multiselect', type: 'checkbox', label: 'Searchable multiselect', icon: Search, preset: 'searchable_multiselect' },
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
      { key: 'month', type: 'month', label: 'Month', icon: CalendarDays, preset: 'month' },
    ],
  },
  {
    key: 'uploads',
    label: 'Uploads',
    fields: [
      { key: 'file-upload', type: 'file', label: 'File upload', icon: FileUp, available: false },
      { key: 'image-upload', type: 'file', label: 'Image upload', icon: ImageIcon, preset: 'image', available: false },
      { key: 'signature', type: 'file', label: 'Signature', icon: PenTool, preset: 'signature', available: false },
    ],
  },
  {
    key: 'advanced',
    label: 'Advanced',
    fields: [
      { key: 'hidden-value', type: 'hidden', label: 'Hidden value', icon: EyeOff, available: false },
    ],
  },
] as const;

const tabs: Array<{ key: InspectorTab; label: string }> = [
  { key: 'general', label: 'General' },
  { key: 'display', label: 'Display' },
  { key: 'input', label: 'Input' },
  { key: 'populate', label: 'Populate' },
  { key: 'suggestions', label: 'Suggestions' },
  { key: 'conditions', label: 'Conditions' },
];

export function FieldSchemaBuilder(props: Parameters<typeof FieldSchemaBuilderContent>[0]) {
  const inheritedTranslate = useFieldTranslation();
  return <FieldTranslationContext.Provider value={props.translate ?? inheritedTranslate}><Theme asChild><Box minHeight="0"><FieldSchemaBuilderContent {...props} /></Box></Theme></FieldTranslationContext.Provider>;
}

function FieldSchemaBuilderContent({
  definition,
  onChange,
  mode,
  schemaLabel,
  activePageKey: controlledActivePageKey,
  onActivePageChange,
  showPageNavigation = true,
  recentFieldKeys,
  onRecentFieldKey,
  favoriteFieldKeys,
  onToggleFavorite,
  capabilities,
  moveBoundaryRef,
  referenceFields,
}: {
  definition: FieldSchemaDefinition;
  onChange: (definition: FieldSchemaDefinition) => void;
  mode: 'definition' | 'override';
  schemaLabel: string;
  activePageKey?: string;
  onActivePageChange?: (pageKey: string) => void;
  showPageNavigation?: boolean;
  recentFieldKeys?: readonly string[];
  onRecentFieldKey?: (key: string) => void;
  favoriteFieldKeys?: readonly string[];
  onToggleFavorite?: (key: string) => void;
  translate?: (message: string) => string;
  capabilities?: FieldSubmissionOptions['capabilities'];
  moveBoundaryRef?: React.RefObject<HTMLElement | null>;
  referenceFields?: readonly FieldDefinition[];
}) {
  const translate = useFieldTranslation();
  const paletteDialogFocus = useRef<ReturnType<typeof createDialogFocusHandlers> | null>(null);
  const settingsDialogFocus = useRef<ReturnType<typeof createDialogFocusHandlers> | null>(null);
  paletteDialogFocus.current ??= createDialogFocusHandlers();
  settingsDialogFocus.current ??= createDialogFocusHandlers();
  const firstSelection = useMemo(() => definition.groups[0]
    ? { kind: 'group' as const, key: definition.groups[0].key }
    : undefined, [definition.groups]);
  const [selection, setSelection] = useState<FieldSelection | undefined>(firstSelection);
  const [settingsDraft, setSettingsDraft] = useState<SettingsDraft>();
  const [createdBaseline, setCreatedBaseline] = useState<FieldSchemaDefinition>();
  const [fieldTargetGroupKey, setFieldTargetGroupKey] = useState<string>();
  const [groupTargetParentKey, setGroupTargetParentKey] = useState<string | null>(null);
  const [placementIndex, setPlacementIndex] = useState(0);
  const [draggedFieldKey, setDraggedFieldKey] = useState<string>();
  const [draggedGroupKey, setDraggedGroupKey] = useState<string>();
  const [draggedPaletteField, setDraggedPaletteField] = useState<PaletteField>();
  const [keyboardMove, setKeyboardMove] = useState<{ selection: FieldSelection; baseline: FieldSchemaDefinition; targets: FieldMoveTarget[]; index: number }>();
  const keyboardMoveRef = useRef(keyboardMove);
  keyboardMoveRef.current = keyboardMove;
  const [moveTarget, setMoveTarget] = useState<FieldMoveTarget>();
  const [moveNotice, setMoveNotice] = useState('');
  const builderRef = useRef<HTMLElement>(null);
  const moveHintId = useId();
  const dragBaseline = useRef<FieldSchemaDefinition | undefined>(undefined);
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  const latestDefinition = useRef(definition);
  latestDefinition.current = definition;
  const commitDefinition = (next: FieldSchemaDefinition) => { latestDefinition.current = next; onChange(next); };
  const pointerDrag = useRef<{ selection: FieldSelection; pointerId: number; element: HTMLElement; startX: number; startY: number; moved: boolean } | undefined>(undefined);
  const suppressDragClick = useRef(false);
  const paletteCloseTimer = useRef<number | undefined>(undefined);
  const resetMovement = useCallback((notice?: string) => {
    const pointer = pointerDrag.current;
    pointerDrag.current = undefined;
    if (pointer?.moved) suppressDragClick.current = true;
    if (pointer?.element.hasPointerCapture(pointer.pointerId)) pointer.element.releasePointerCapture(pointer.pointerId);
    window.clearTimeout(paletteCloseTimer.current);
    paletteCloseTimer.current = undefined;
    dragBaseline.current = undefined;
    keyboardMoveRef.current = undefined;
    setKeyboardMove(undefined);
    setMoveTarget(undefined);
    setDraggedFieldKey(undefined);
    setDraggedGroupKey(undefined);
    setDraggedPaletteField(undefined);
    if (notice) setMoveNotice(notice);
  }, []);
  useEffect(() => {
    const clearDrag = () => resetMovement();
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape' && dragBaseline.current) resetMovement(translate('Move cancelled.')); };
    const blur = () => { if (dragBaseline.current) resetMovement(translate('Move cancelled.')); };
    document.addEventListener('dragend', clearDrag);
    document.addEventListener('drop', clearDrag);
    document.addEventListener('keydown', cancel);
    window.addEventListener('blur', blur);
    return () => { window.clearTimeout(paletteCloseTimer.current); document.removeEventListener('dragend', clearDrag); document.removeEventListener('drop', clearDrag); document.removeEventListener('keydown', cancel); window.removeEventListener('blur', blur); };
  }, [resetMovement, translate]);
  useEffect(() => {
    if (dragBaseline.current && (dragBaseline.current !== definition || mode !== 'definition')) resetMovement(translate('Content changed. Start the move again.'));
  }, [definition, mode, resetMovement, translate]);
  useEffect(() => () => {
    const pointer = pointerDrag.current;
    pointerDrag.current = undefined;
    if (pointer?.element.hasPointerCapture(pointer.pointerId)) pointer.element.releasePointerCapture(pointer.pointerId);
  }, []);
  const [internalActivePageKey, setInternalActivePageKey] = useState<string | undefined>(definition.groups[0]?.key);
  const activePageKey = controlledActivePageKey ?? internalActivePageKey;
  const previousActivePageKey = useRef(activePageKey);
  useEffect(() => {
    const changed = previousActivePageKey.current !== activePageKey;
    previousActivePageKey.current = activePageKey;
    if (changed && (keyboardMoveRef.current || pointerDrag.current)) resetMovement(translate('Move cancelled.'));
  }, [activePageKey, resetMovement, translate]);
  const setActivePageKey = useCallback((pageKey: string | undefined) => {
    setInternalActivePageKey(pageKey);
    if (pageKey) onActivePageChange?.(pageKey);
  }, [onActivePageChange]);
  const selectedGroup = settingsDraft?.kind === 'group' ? settingsDraft.value : undefined;
  const selectedField = settingsDraft?.kind === 'field' ? settingsDraft.value : undefined;
  const [settingsError, setSettingsError] = useState(false);
  const selectedGroupIsPage = Boolean(selectedGroup && definition.groups.some((group) => group.key === selectedGroup.key));
  const selectionRemovable = Boolean(selection && !(selection.kind === 'group'
    && definition.groups.length === 1
    && definition.groups[0]?.key === selection.key));
  const allFields = useMemo(() => referenceFields ?? flattenFields(definition.groups), [definition.groups, referenceFields]);

  useEffect(() => {
    if (selection?.kind === 'group' && !findGroup(latestDefinition.current, selection.key)) setSelection(firstSelection);
    if (selection?.kind === 'field' && !findField(definition, selection.key)) setSelection(firstSelection);
    if (!definition.groups.some((group) => group.key === activePageKey)) setActivePageKey(definition.groups[0]?.key);
  }, [activePageKey, definition, firstSelection, selection, setActivePageKey]);

  const edit = (nextSelection: FieldSelection) => {
    setSettingsError(false);
    setSelection(nextSelection);
    const value = nextSelection.kind === 'field'
      ? findField(definition, nextSelection.key)
      : findGroup(latestDefinition.current, nextSelection.key);
    if (value) setSettingsDraft({ kind: nextSelection.kind, value: structuredClone(value) } as SettingsDraft);
    const owningPage = nextSelection.kind === 'group'
      ? definition.groups.find((page) => page.key === nextSelection.key)
      : definition.groups.find((page) => flattenGroups([page]).some((group) => group.fields.some((field) => field.key === nextSelection.key)));
    if (owningPage) setActivePageKey(owningPage.key);
    if (nextSelection.kind === 'field') {
      const owner = flattenGroups(latestDefinition.current.groups).find((group) => group.fields.some((field) => field.key === nextSelection.key));
      setFieldTargetGroupKey(owner?.key);
      setPlacementIndex(owner?.fields.findIndex((field) => field.key === nextSelection.key) ?? 0);
    } else {
      const parentKey = groupParentKey(latestDefinition.current, nextSelection.key) ?? null;
      setGroupTargetParentKey(parentKey);
      const siblings = parentKey ? findGroup(latestDefinition.current, parentKey)?.groups ?? [] : latestDefinition.current.groups;
      setPlacementIndex(Math.max(0, siblings.findIndex((group) => group.key === nextSelection.key)));
    }
    setCreatedBaseline(undefined);
  };

  const createBasicElement = (fieldType: FieldType, label: string, preset: FieldPreset = 'default') => {
    let schema = latestDefinition.current;
    let groupKey = insertionGroupKey(schema, selection, activePageKey);
    let createdPageKey: string | undefined;
    if (!groupKey) {
      const page = addPage(schema);
      schema = page.schema;
      groupKey = page.groupKey;
      createdPageKey = page.groupKey;
    }
    const result = addFieldPreset(schema, groupKey, fieldType, label, preset);
    commitDefinition(result.schema);
    setSelection({ kind: 'field', key: result.fieldKey });
    setSettingsDraft({ kind: 'field', value: structuredClone(findField(result.schema, result.fieldKey)!) });
    setPlacementIndex(findGroup(result.schema, groupKey)?.fields.length ? findGroup(result.schema, groupKey)!.fields.length - 1 : 0);
    setFieldTargetGroupKey(groupKey);
    setCreatedBaseline(schema);
    setMobileLibraryOpen(false);
    if (createdPageKey) setActivePageKey(createdPageKey);
  };

  const openPaletteAt = (groupKey: string) => {
    setSelection({ kind: 'group', key: groupKey });
    setActivePageKey(definition.groups.some((group) => group.key === groupKey) ? groupKey : activePageKey);
    setMobileLibraryOpen(true);
  };

  const createBasicElementAt = (field: PaletteField, groupKey: string, index: number) => {
    if (dragBaseline.current && dragBaseline.current !== latestDefinition.current) { resetMovement(translate('Content changed. Start the move again.')); return; }
    const result = addFieldPreset(latestDefinition.current, groupKey, field.type, field.label, field.preset);
    const schema = moveFieldToGroup(result.schema, result.fieldKey, groupKey, index);
    commitDefinition(schema);
    setSelection({ kind: 'field', key: result.fieldKey });
    setFieldTargetGroupKey(groupKey);
    setDraggedPaletteField(undefined);
  };

  const createPageElement = () => {
    const result = addPage(latestDefinition.current);
    commitDefinition(result.schema);
    setActivePageKey(result.groupKey);
    setSelection({ kind: 'group', key: result.groupKey });
    setSettingsDraft(undefined);
    setFieldTargetGroupKey(undefined);
    setCreatedBaseline(undefined);
  };

  const createContainerElement = () => {
    let schema = latestDefinition.current;
    let parentKey = insertionGroupKey(schema, selection, activePageKey);
    let createdPageKey: string | undefined;
    if (!parentKey) {
      const page = addPage(schema);
      schema = page.schema;
      parentKey = page.groupKey;
      createdPageKey = page.groupKey;
    }
    const result = addContainer(schema, parentKey);
    commitDefinition(result.schema);
    setSelection({ kind: 'group', key: result.groupKey });
    setSettingsDraft({ kind: 'group', value: structuredClone(findGroup(result.schema, result.groupKey)!) });
    setGroupTargetParentKey(parentKey);
    setPlacementIndex(findGroup(result.schema, parentKey)?.groups.length ? findGroup(result.schema, parentKey)!.groups.length - 1 : 0);
    setFieldTargetGroupKey(undefined);
    setCreatedBaseline(definition);
    setMobileLibraryOpen(false);
    if (createdPageKey) setActivePageKey(createdPageKey);
  };

  const closeSettings = () => {
    setSettingsError(false);
    if (createdBaseline) commitDefinition(createdBaseline);
    setSettingsDraft(undefined);
    setCreatedBaseline(undefined);
    setFieldTargetGroupKey(undefined);
  };

  const applySettings = () => {
    if (!settingsDraft) return;
    const present = settingsDraft.kind === 'field' ? findField(latestDefinition.current, settingsDraft.value.key) : findGroup(latestDefinition.current, settingsDraft.value.key);
    if (!present) { setSettingsError(true); return; }
    let next = settingsDraft.kind === 'field'
      ? updateField(latestDefinition.current, settingsDraft.value.key, () => settingsDraft.value)
      : updateGroup(latestDefinition.current, settingsDraft.value.key, () => settingsDraft.value);
    if (mode === 'definition') {
      const parentKey = settingsDraft.kind === 'field' ? fieldTargetGroupKey : groupTargetParentKey;
      if (parentKey !== undefined) next = moveSelectionToPosition(next, { kind: settingsDraft.kind, key: settingsDraft.value.key }, parentKey, placementIndex);
    }
    try {
      const keys = new Set(flattenFields(next.groups).map((field) => field.key));
      const references = (referenceFields ?? []).filter((field) => !keys.has(field.key));
      validateFieldSchemaDefinition(references.length && next.groups[0]
        ? { ...next, groups: next.groups.map((group, index) => index === 0 ? { ...group, fields: [...group.fields, ...references] } : group) }
        : next);
    }
    catch { setSettingsError(true); return; }
    setSettingsError(false);
    commitDefinition(next);
    setSettingsDraft(undefined);
    setCreatedBaseline(undefined);
    setFieldTargetGroupKey(undefined);
  };

  const removeSelected = () => {
    if (!selection) return;
    commitDefinition(removeSelection(latestDefinition.current, selection));
    setSettingsDraft(undefined);
    setCreatedBaseline(undefined);
    setFieldTargetGroupKey(undefined);
    setSelection(undefined);
  };

  const duplicateFieldElement = (fieldKey: string) => {
    if (mode !== 'definition') return;
    const result = duplicateField(latestDefinition.current, fieldKey);
    commitDefinition(result.schema);
    setSelection({ kind: 'field', key: result.fieldKey });
  };

  const removeFieldElement = (fieldKey: string) => {
    if (mode !== 'definition') return;
    commitDefinition(removeSelection(latestDefinition.current, { kind: 'field', key: fieldKey }));
    if (selection?.kind === 'field' && selection.key === fieldKey) setSelection(undefined);
  };

  const moveDraggedGroup = (groupKey: string, targetParentKey: string | null, targetIndex: number) => {
    if (mode !== 'definition' || groupKey === targetParentKey) return;
    const schema = latestDefinition.current;
    if (dragBaseline.current && dragBaseline.current !== schema) { resetMovement(translate('Content changed. Start the move again.')); return; }
    const next = moveGroupToParent(schema, groupKey, targetParentKey, targetIndex);
    if (next === schema) return;
    commitDefinition(next);
    setSelection({ kind: 'group', key: groupKey });
    if (targetParentKey && definition.groups.some((group) => group.key === targetParentKey)) setActivePageKey(targetParentKey);
    setDraggedGroupKey(undefined);
  };

  const selectionLabel = (item: FieldSelection) => item.kind === 'field'
    ? findField(latestDefinition.current, item.key)?.general.label ?? item.key
    : findGroup(latestDefinition.current, item.key)?.label ?? item.key;
  const describeTarget = (item: FieldSelection, target: FieldMoveTarget) => {
    const parts: Record<string, string> = {
      '{label}': selectionLabel(item),
      '{group}': target.parentKey ? findGroup(latestDefinition.current, target.parentKey)?.label || translate('Untitled container') : translate('Pages'),
      '{position}': String(target.position), '{count}': String(target.count),
    };
    return translate('{label}: {group}, position {position} of {count}.').replace(/\{(?:label|group|position|count)\}/gu, (token) => parts[token]);
  };
  const beginNativeMove = (item: FieldSelection) => {
    resetMovement();
    dragBaseline.current = latestDefinition.current;
    setSelection(item);
    if (item.kind === 'field') setDraggedFieldKey(item.key);
    else setDraggedGroupKey(item.key);
    const targets = fieldMoveTargets(latestDefinition.current, item);
    const target = targets[initialFieldMoveTarget(latestDefinition.current, item, targets)];
    if (target) setMoveNotice(describeTarget(item, target));
  };
  const beginKeyboardMove = (item: FieldSelection, event: React.KeyboardEvent<HTMLElement>) => {
    if (mode !== 'definition' || keyboardMoveRef.current || ![' ', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    resetMovement();
    const baseline = latestDefinition.current;
    const targets = fieldMoveTargets(baseline, item);
    if (!targets.length) return;
    const index = initialFieldMoveTarget(baseline, item, targets);
    const session = { selection: item, baseline, targets, index };
    keyboardMoveRef.current = session;
    dragBaseline.current = baseline;
    setKeyboardMove(session);
    setSelection(item);
    setMoveTarget(targets[index]);
    setMoveNotice(describeTarget(item, targets[index]));
  };
  const moveWithKeyboard = (event: React.KeyboardEvent<HTMLElement>) => {
    const session = keyboardMoveRef.current;
    if (!session) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'].includes(event.key)) return;
    if (event.key !== 'Tab') event.preventDefault();
    event.stopPropagation();
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) return;
    if (['Escape', 'Tab'].includes(event.key)) { resetMovement(translate('Move cancelled.')); return; }
    if (session.baseline !== latestDefinition.current) { resetMovement(translate('Content changed. Start the move again.')); return; }
    if (event.key === 'Enter' || event.key === ' ') {
      const target = session.targets[session.index];
      const next = moveSelectionToPosition(latestDefinition.current, session.selection, target.parentKey, target.index);
      const label = selectionLabel(session.selection);
      resetMovement(translate('Moved {label}.').replace('{label}', label));
      commitDefinition(next);
      if (target.pageKey) setActivePageKey(target.pageKey);
      window.requestAnimationFrame(() => {
        if (latestDefinition.current !== next) return;
        const attribute = session.selection.kind === 'field' ? 'data-field-drag-handle' : 'data-group-drag-handle';
        Array.from(builderRef.current?.querySelectorAll<HTMLElement>(`[${attribute}]`) ?? []).find((element) => element.getAttribute(attribute) === session.selection.key)?.focus();
      });
      return;
    }
    const index = nextFieldMoveTarget(session.index, event.key, session.targets.length);
    const next = { ...session, index };
    keyboardMoveRef.current = next;
    setKeyboardMove(next);
    setMoveTarget(next.targets[index]);
    setMoveNotice(describeTarget(next.selection, next.targets[index]));
  };

  const dropOnPage = (groupKey: string, index: number, event: React.DragEvent<HTMLElement>) => {
    if (mode !== 'definition') return;
    const schema = latestDefinition.current;
    if (dragBaseline.current && dragBaseline.current !== schema) { resetMovement(translate('Content changed. Start the move again.')); return; }
    const page = findGroup(schema, groupKey);
    if (!page || (!draggedFieldKey && !draggedGroupKey && !draggedPaletteField)) return;
    event.preventDefault();
    if (draggedFieldKey) {
      commitDefinition(moveFieldToGroup(schema, draggedFieldKey, groupKey, page.fields.length));
      setSelection({ kind: 'field', key: draggedFieldKey });
      setDraggedFieldKey(undefined);
    } else if (draggedGroupKey && draggedGroupKey !== groupKey) {
      const rect = event.currentTarget.getBoundingClientRect();
      if (schema.groups.some((group) => group.key === draggedGroupKey)) moveDraggedGroup(draggedGroupKey, null, index + (event.clientX >= rect.x + rect.width / 2 ? 1 : 0));
      else moveDraggedGroup(draggedGroupKey, groupKey, page.groups.length);
    } else if (draggedPaletteField) createBasicElementAt(draggedPaletteField, groupKey, page.fields.length);
    setActivePageKey(groupKey);
  };

  const beginPointerDrag = (key: string, event: React.PointerEvent<HTMLElement>, kind: FieldSelection['kind'] = 'field') => {
    const actionButton = (event.target as HTMLElement).closest<HTMLButtonElement>('button[aria-label]');
    if (mode !== 'definition' || event.pointerType === 'mouse' || event.button !== 0 || !event.isPrimary || pointerDrag.current || actionButton && !actionButton.matches('[data-field-drag-handle], [data-group-drag-handle]') || !(event.target as HTMLElement).closest('[data-field-drag-handle], [data-group-drag-handle]')) return;
    dragBaseline.current = latestDefinition.current;
    pointerDrag.current = { selection: { kind, key }, pointerId: event.pointerId, element: event.currentTarget, startX: event.clientX, startY: event.clientY, moved: false };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { resetMovement(translate('Move cancelled.')); }
  };

  const pointerTargetAt = (item: FieldSelection, event: React.PointerEvent<HTMLElement>): FieldMoveTarget | undefined => {
    const schema = latestDefinition.current;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    if (!target || !(moveBoundaryRef?.current ?? builderRef.current)?.contains(target)) return undefined;
    const pageKey = target?.closest<HTMLElement>('[data-page-key]')?.dataset.pageKey;
    const gridKey = target.closest<HTMLElement>('[data-layout-grid]')?.dataset.layoutGrid;
    const groupKey = target.closest<HTMLElement>('[data-group-key]')?.dataset.groupKey;
    let parentKey: string | null | undefined;
    let boundary = 0;
    if (item.kind === 'group') {
      if (pageKey) {
        if (schema.groups.some((group) => group.key === item.key)) {
          parentKey = null;
          const page = target.closest<HTMLElement>('[data-page-key]')!;
          const rect = page.getBoundingClientRect();
          boundary = schema.groups.findIndex((group) => group.key === pageKey) + (event.clientX >= rect.x + rect.width / 2 ? 1 : 0);
        } else { parentKey = pageKey; boundary = findGroup(schema, pageKey)?.groups.length ?? 0; }
      } else if (gridKey) { parentKey = gridKey; boundary = findGroup(schema, gridKey)?.groups.length ?? 0; }
      else if (groupKey) {
        parentKey = groupParentKey(schema, groupKey) ?? null;
        const siblings = parentKey ? findGroup(schema, parentKey)?.groups ?? [] : schema.groups;
        const header = target.closest<HTMLElement>('[data-group-drag-handle]');
        const rect = header?.getBoundingClientRect();
        boundary = siblings.findIndex((group) => group.key === groupKey) + (rect && event.clientY >= rect.y + rect.height / 2 ? 1 : 0);
      }
    } else {
      parentKey = gridKey ?? pageKey;
      if (!parentKey) return undefined;
      const fields = findGroup(schema, parentKey)?.fields ?? [];
      const targetField = target.closest<HTMLElement>('[data-field-key]');
      const targetIndex = targetField ? fields.findIndex((field) => field.key === targetField.dataset.fieldKey) : -1;
      const rect = targetField?.getBoundingClientRect();
      const after = rect && targetIndex >= 0 && (fields[targetIndex].general.width < 12 ? event.clientX >= rect.x + rect.width / 2 : event.clientY >= rect.y + rect.height / 2);
      boundary = targetIndex >= 0 ? targetIndex + (after ? 1 : 0) : fields.length;
    }
    if (parentKey === undefined) return undefined;
    const siblings = item.kind === 'field' ? findGroup(schema, parentKey ?? '')?.fields ?? [] : parentKey ? findGroup(schema, parentKey)?.groups ?? [] : schema.groups;
    const sourceIndex = siblings.findIndex((candidate) => candidate.key === item.key);
    const index = boundary - (sourceIndex >= 0 && sourceIndex < boundary ? 1 : 0);
    return fieldMoveTargets(schema, item).find((candidate) => candidate.parentKey === parentKey && candidate.index === index);
  };

  const updatePointerDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (dragBaseline.current !== latestDefinition.current) { resetMovement(translate('Content changed. Start the move again.')); return; }
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.moved = true;
    event.preventDefault();
    setSelection(drag.selection);
    if (drag.selection.kind === 'field') setDraggedFieldKey(drag.selection.key);
    else setDraggedGroupKey(drag.selection.key);
    const target = pointerTargetAt(drag.selection, event);
    setMoveTarget(target);
    setMoveNotice(target ? describeTarget(drag.selection, target) : translate('That position is unavailable.'));
  };

  const finishPointerDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved) { resetMovement(); return; }
    suppressDragClick.current = true;
    if (dragBaseline.current !== latestDefinition.current) { resetMovement(translate('Content changed. Start the move again.')); return; }
    const target = pointerTargetAt(drag.selection, event);
    if (!target) { resetMovement(translate('Move cancelled.')); return; }
    const next = moveSelectionToPosition(latestDefinition.current, drag.selection, target.parentKey, target.index);
    resetMovement(translate('Moved {label}.').replace('{label}', selectionLabel(drag.selection)));
    commitDefinition(next);
    if (target.pageKey) setActivePageKey(target.pageKey);
  };

  const cancelPointerDrag = () => {
    if (!pointerDrag.current) return;
    suppressDragClick.current = pointerDrag.current.moved;
    resetMovement(translate('Move cancelled.'));
  };

  return (
    <>
      <section ref={builderRef} data-form-builder-canvas className="w-full min-w-0" aria-label={translate('{label} builder').replace('{label}', schemaLabel)} onPointerDownCapture={() => { suppressDragClick.current = false; if (keyboardMoveRef.current) resetMovement(translate('Move cancelled.')); }} onKeyDownCapture={(event) => { suppressDragClick.current = false; moveWithKeyboard(event); if (event.key === 'Escape') cancelPointerDrag(); }} onBlurCapture={(event) => { if (keyboardMoveRef.current && !event.currentTarget.contains(event.relatedTarget)) resetMovement(translate('Move cancelled.')); }} onClickCapture={(event) => { if (suppressDragClick.current) { suppressDragClick.current = false; event.preventDefault(); event.stopPropagation(); } }}>
        <span id={moveHintId} className="sr-only">{translate('Use arrow keys to choose a position. Press Enter or Space to move, or Escape to cancel.')}</span>
        {/* Pointer announcements must not shift the cards under the finger. */}
        <p role="status" aria-live="polite" aria-atomic="true" className={moveNotice && keyboardMove ? "" : "sr-only"}>{moveNotice}</p>
        <div className="grid w-full min-w-0 items-start gap-2">
          <div className="w-full min-w-0">
            {definition.groups.length > 0 && (
            <Tabs value={activePageKey ?? ''} onValueChange={(pageKey) => { setActivePageKey(pageKey); setSelection({ kind: 'group', key: pageKey }); }}>
              {showPageNavigation && <div className="flex min-w-0 items-end pl-1 pt-1" aria-label={translate('Page tabs')}>
                <TabsList aria-label={translate('{label} pages').replace('{label}', schemaLabel)} className="min-w-0 flex-1 overflow-x-auto">
                  {definition.groups.map((group, index) => <TabsTrigger key={group.key} value={group.key} data-page-key={group.key} data-group-drag-handle={group.key} style={{ touchAction: mode === 'definition' ? 'none' : undefined }} aria-describedby={mode === 'definition' ? moveHintId : undefined} onClick={() => setSelection({ kind: 'group', key: group.key })} onKeyDown={(event) => beginKeyboardMove({ kind: 'group', key: group.key }, event)} onPointerDown={(event) => beginPointerDrag(group.key, event, 'group')} onPointerMove={updatePointerDrag} onPointerUp={finishPointerDrag} onPointerCancel={cancelPointerDrag} onLostPointerCapture={cancelPointerDrag} draggable={mode === 'definition'} onDragStart={(event) => { if (mode !== 'definition') return; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData(FIELD_GROUP_DRAG_TYPE, group.key); beginNativeMove({ kind: 'group', key: group.key }); }} onDragOver={(event) => { if (draggedFieldKey || draggedGroupKey || draggedPaletteField) { event.preventDefault(); if (!draggedGroupKey || !latestDefinition.current.groups.some((page) => page.key === draggedGroupKey)) setActivePageKey(group.key); } }} onDrop={(event) => dropOnPage(group.key, index, event)} onDragEnd={() => setDraggedGroupKey(undefined)} className="shrink-0">{group.label || translate('Page {number}').replace('{number}', String(group.sort_order + 1))}</TabsTrigger>)}
                  {mode === 'definition' && <ThemeIconButton variant="ghost" type="button" className="whitespace-normal grid shrink-0 place-items-center" aria-label={translate('Add page')} title={translate('Add page')} onClick={createPageElement}><Plus className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>}
                </TabsList>
                {activePageKey && <ThemeIconButton variant="ghost" type="button" className="whitespace-normal grid shrink-0 place-items-center" aria-label={translate('Page settings')} title={translate('Page settings')} onClick={() => edit({ kind: 'group', key: activePageKey })}><Settings2 className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>}
              </div>}
            {definition.groups.map((group) => (
                  <TabsContent key={group.key} value={group.key} className="relative w-full" forceMount hidden={activePageKey !== group.key} {...(!showPageNavigation ? { 'aria-labelledby': undefined } : {})} aria-label={showPageNavigation ? undefined : group.label || translate('Page {number}').replace('{number}', String(group.sort_order + 1))}>
                  {activePageKey === group.key && <PreviewGroup
                    group={group}
                    structuralEditing={mode === 'definition'}
                    isPage
                    pageAction={!showPageNavigation && activePageKey && group.key === activePageKey && <>
                      {mode === 'definition' && <ThemeIconButton type="button" data-group-drag-handle={group.key} aria-label={translate('Move {label}').replace('{label}', group.label)} aria-describedby={moveHintId} style={{ touchAction: 'none' }} className="grid shrink-0 self-start place-items-center" onKeyDown={(event) => beginKeyboardMove({ kind: 'group', key: group.key }, event)} onPointerDown={(event) => beginPointerDrag(group.key, event, 'group')} onPointerMove={updatePointerDrag} onPointerUp={finishPointerDrag} onPointerCancel={cancelPointerDrag} onLostPointerCapture={cancelPointerDrag}><GripVertical className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>}
                      <ThemeIconButton variant="ghost" type="button" className="whitespace-normal grid shrink-0 self-start place-items-center" aria-label={translate('Page settings')} title={translate('Page settings')} onClick={() => edit({ kind: 'group', key: activePageKey })}><Settings2 className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>
                    </>}
                    draggedFieldKey={draggedFieldKey}
                    draggedPaletteField={draggedPaletteField}
                    draggedGroupKey={draggedGroupKey}
                    selection={selection}
                    moveTarget={moveTarget}
                    moveHintId={moveHintId}
                    onKeyboardMove={beginKeyboardMove}
                    onDragEnd={() => setDraggedFieldKey(undefined)}
                    onDragStart={(key) => beginNativeMove({ kind: 'field', key })}
                    onDropField={(fieldKey, groupKey, index) => {
                      if (dragBaseline.current && dragBaseline.current !== latestDefinition.current) { resetMovement(translate('Content changed. Start the move again.')); return; }
                      commitDefinition(moveFieldToGroup(latestDefinition.current, fieldKey, groupKey, index));
                      setSelection({ kind: 'field', key: fieldKey });
                      setDraggedFieldKey(undefined);
                    }}
                    onDropPalette={createBasicElementAt}
                    onAddPaletteField={openPaletteAt}
                    onSelect={setSelection}
                    onGroupDragStart={(key) => beginNativeMove({ kind: 'group', key })}
                    onGroupDragEnd={() => setDraggedGroupKey(undefined)}
                    onGroupDrop={(groupKey, targetGroupKey, targetIsPage, inside, after = false) => {
                      if (inside) {
                        moveDraggedGroup(groupKey, targetGroupKey, findGroup(latestDefinition.current, targetGroupKey)?.groups.length ?? 0);
                        return;
                      }
                      if (targetIsPage) { moveDraggedGroup(groupKey, targetGroupKey, findGroup(latestDefinition.current, targetGroupKey)?.groups.length ?? 0); return; }
                      const parentKey = groupParentKey(latestDefinition.current, targetGroupKey);
                      const siblings = parentKey ? findGroup(latestDefinition.current, parentKey)?.groups ?? [] : definition.groups;
                      const targetIndex = siblings.findIndex((group) => group.key === targetGroupKey);
                      moveDraggedGroup(groupKey, parentKey ?? null, Math.max(0, targetIndex) + (after ? 1 : 0));
                    }}
                    onEdit={edit}
                    onDuplicateField={duplicateFieldElement}
                    onRemoveField={removeFieldElement}
                    onSetFieldWidth={(fieldKey, width) => commitDefinition(updateField(latestDefinition.current, fieldKey, (field) => ({ ...field, general: { ...field.general, width } })))}
                    onPointerStart={beginPointerDrag}
                    onPointerMove={updatePointerDrag}
                    onPointerEnd={finishPointerDrag}
                    onPointerCancel={cancelPointerDrag}
                  />}
                </TabsContent>
              ))}
            </Tabs>
            )}
            {definition.groups.length === 0 && (
            <div className="grid place-items-center">
              <div>
                <p>{translate('Start your first page.')}</p>
                <p className="mt-1">{translate('Choose a field to create the first page automatically, or start with an empty page.')}</p>
                {mode === 'definition' && <Button type="button" variant="outline" className="mt-2" onClick={createPageElement}>{translate('Add empty page')}</Button>}
              </div>
            </div>
            )}
          </div>
        </div>
      </section>

      <Dialog open={mobileLibraryOpen} onOpenChange={setMobileLibraryOpen}>
        <DialogContent maxHeight="90vh" className="overflow-y-auto" onOpenAutoFocus={(event) => paletteDialogFocus.current!.open(event)} onCloseAutoFocus={(event) => paletteDialogFocus.current!.close(event, undefined, true)}>
          <DialogHeader>
            <DialogTitle>{translate('Add field or container')}</DialogTitle>
            <DialogDescription className="sr-only">{translate('Choose one element for the current page.')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="overflow-y-auto">
            <ElementPickerPanel capabilities={capabilities} presentation="dialog" recentFieldKeys={recentFieldKeys} onRecentFieldKey={onRecentFieldKey} favoriteFieldKeys={favoriteFieldKeys} onToggleFavorite={onToggleFavorite} onAddField={createBasicElement} onAddContainer={createContainerElement} onPaletteDragStart={(field) => { dragBaseline.current = latestDefinition.current; setDraggedFieldKey(undefined); setDraggedGroupKey(undefined); setDraggedPaletteField(field); onRecentFieldKey?.(field.key); window.clearTimeout(paletteCloseTimer.current); paletteCloseTimer.current = window.setTimeout(() => { paletteCloseTimer.current = undefined; setMobileLibraryOpen(false); }, 0); }} onPaletteDragEnd={() => setDraggedPaletteField(undefined)} />
          </DialogBody>
        <ThemeDialog.Close><Button type="button">{translate('Cancel')}</Button></ThemeDialog.Close>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(settingsDraft)} onOpenChange={(open) => { if (!open) closeSettings(); }}>
        <DialogContent maxHeight="90vh" className="overflow-y-auto" onOpenAutoFocus={(event) => settingsDialogFocus.current!.open(event)} onCloseAutoFocus={(event) => settingsDialogFocus.current!.close(event, undefined, true)}>
          <DialogHeader>
            <DialogTitle className="[overflow-wrap:anywhere]">{selectedField?.general.label || selectedGroup?.label || translate('Element settings')}</DialogTitle>
            <DialogDescription>{mode === 'override' ? translate('Edit the settings this Network may override.') : selectedField ? translate('Configure this field.') : translate('Configure this layout element.')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="overflow-y-auto">
            {settingsError && <p role="alert" >{translate('Check required sources, saved source settings, values, and missing or circular field references.')}</p>}
            {selectedField ? (
              <>
                {mode === 'definition' && (
                  <div className="grid grid-cols-2 gap-2">
                    <Control label={translate('Place in')} htmlFor="field-placement">
                      <Select.Root value={fieldTargetGroupKey ?? ''} onValueChange={(selectedValue) => { setFieldTargetGroupKey(selectedValue); setPlacementIndex(findGroup(latestDefinition.current, selectedValue)?.fields.filter((field) => field.key !== selectedField.key).length ?? 0); }}><Select.Trigger id="field-placement" placeholder={translate('Select an available field')} /><Select.Content>
                        {flattenGroups(definition.groups).map((group) => <Select.Item key={group.key} value={group.key}>{definition.groups.some((page) => page.key === group.key) ? translate('Page: {label}').replace('{label}', group.label) : translate('Container: {label}').replace('{label}', group.label)}</Select.Item>)}
                      </Select.Content></Select.Root>
                    </Control>
                    <Control label={translate('Position')} htmlFor="field-position">
                      <Input id="field-position" type="number" min={1} max={(findGroup(definition, fieldTargetGroupKey ?? '')?.fields.filter((field) => field.key !== selectedField.key).length ?? 0) + 1} value={placementIndex + 1} onChange={(event) => setPlacementIndex(Math.max(0, Number(event.target.value) - 1))} />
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
              <>
              {mode === 'definition' && <div className="grid grid-cols-2 gap-2">
                <Control label={translate('Place in')} htmlFor="group-placement">
                  <Select.Root value={groupTargetParentKey || '@pages'} onValueChange={(selectedValue) => { const parentKey = selectedValue === '@pages' ? null : selectedValue; setGroupTargetParentKey(parentKey); const siblings = parentKey ? findGroup(latestDefinition.current, parentKey)?.groups ?? [] : latestDefinition.current.groups; setPlacementIndex(siblings.filter((group) => group.key !== selectedGroup.key).length); }}><Select.Trigger id="group-placement" placeholder={translate('Select an available field')} /><Select.Content>
                    {!selectedGroup.repeat && <Select.Item value="@pages">{translate('Pages')}</Select.Item>}
                    {flattenGroups(definition.groups).filter((group) => group.key !== selectedGroup.key && (group.key === groupParentKey(definition, selectedGroup.key) || moveGroupToParent(definition, selectedGroup.key, group.key, group.groups.length) !== definition)).map((group) => <Select.Item key={group.key} value={group.key}>{group.label}</Select.Item>)}
                  </Select.Content></Select.Root>
                </Control>
                <Control label={translate('Position')} htmlFor="group-position">
                  <Input id="group-position" type="number" min={1} max={(groupTargetParentKey ? findGroup(definition, groupTargetParentKey)?.groups ?? [] : definition.groups).filter((group) => group.key !== selectedGroup.key).length + 1} value={placementIndex + 1} onChange={(event) => setPlacementIndex(Math.max(0, Number(event.target.value) - 1))} />
                </Control>
              </div>}
              <GroupInspector
                group={selectedGroup}
                isPage={mode === 'definition' ? groupTargetParentKey === null : selectedGroupIsPage}
                identityLocked={mode === 'override'}
                onChange={(group) => setSettingsDraft({ kind: 'group', value: group })}
              />
              </>
            ) : null}
          </DialogBody>
          <DialogFooter>
            <div className="flex w-full items-center gap-2">
              {selectionRemovable && mode === 'definition' && <IconButton label={translate('Remove element')} danger onClick={removeSelected}><Trash2 /></IconButton>}
              <div className="ml-auto flex items-center gap-2">
                <Button type="button" variant="outline" onClick={closeSettings}>{translate('Cancel')}</Button>
                <Button type="button" onClick={applySettings}>{translate('Apply')}</Button>
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ElementPickerPanel({
  onAddField,
  onAddContainer,
  onPaletteDragStart,
  onPaletteDragEnd,
  recentFieldKeys = [],
  onRecentFieldKey,
  favoriteFieldKeys = [],
  onToggleFavorite,
  presentation = 'sidebar',
  capabilities,
}: {
  onAddField: (fieldType: FieldType, label: string, preset?: FieldPreset) => void;
  onAddContainer: () => void;
  onPaletteDragStart: (field: PaletteField) => void;
  onPaletteDragEnd: () => void;
  recentFieldKeys?: readonly string[];
  onRecentFieldKey?: (key: string) => void;
  favoriteFieldKeys?: readonly string[];
  onToggleFavorite?: (key: string) => void;
  presentation?: 'sidebar' | 'dialog';
  capabilities?: FieldSubmissionOptions['capabilities'];
}) {
  const translate = useFieldTranslation();
  const [search, setSearch] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<ReadonlySet<string>>(() => new Set(['basic-information']));
  const normalizedSearch = search.trim().toLowerCase();
  const recentFields = recentFieldKeys.slice(0, 5)
    .map((key) => fieldPalette.flatMap((category) => category.fields).find((field) => field.key === key))
    .filter((field): field is PaletteField => Boolean(field && paletteFieldAvailable(field, capabilities)));
  const remember = (field: PaletteField) => onRecentFieldKey?.(field.key);
  const addField = (field: PaletteField) => { remember(field); onAddField(field.type, field.label, field.preset); };
  const isFavorite = (field: PaletteField) => favoriteFieldKeys.includes(field.key);
  const paletteButton = (field: PaletteField) => <PaletteButton key={field.key} label={staticLabel(field.label, translate)} icon={field.icon} favorite={isFavorite(field)} favoriteLabel={translate(isFavorite(field) ? 'Remove favorite field' : 'Favorite field')} onToggleFavorite={onToggleFavorite ? () => onToggleFavorite(field.key) : undefined} onClick={() => addField(field)} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData(FIELD_PALETTE_DRAG_TYPE, field.key); remember(field); onPaletteDragStart(field); }} onDragEnd={onPaletteDragEnd} />;
  const categories = fieldPalette
    .map((category) => ({
      ...category,
      fields: category.fields.filter((field) => paletteFieldAvailable(field, capabilities) && `${staticLabel(category.label, translate)} ${staticLabel(field.label, translate)}`.toLowerCase().includes(normalizedSearch)),
    }))
    .filter((category) => category.fields.length > 0);
  return (
    <aside className={presentation === "sidebar" ? "h-fit max-h-[calc(100vh-12rem)] overflow-y-auto lg:sticky lg:top-4" : ""} aria-label={translate('Field library')}>
      <div className="sticky top-0 z-10">
        {presentation === 'sidebar' && <><h3 >{translate('Add fields')}</h3><p className="mt-0.5">{translate('Choose an element for the current page.')}</p></>}
        <label className={`relative block ${presentation === "sidebar" ? "mt-2" : ""} `}>
          <span className="sr-only">{translate('Search fields')}</span>
          <Input type="search" value={search} placeholder={translate('Search fields')} onChange={(event) => setSearch(event.target.value)}><TextField.Slot><Search size={16} aria-hidden="true" /></TextField.Slot></Input>
        </label>
      </div>

      <div className="space-y-1">
        {normalizedSearch === '' && recentFields.length > 0 && <section aria-labelledby="field-library-recent">
          <h4 id="field-library-recent" className="mb-2">{translate('Recent fields')}</h4>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {recentFields.map(paletteButton)}
          </div>
        </section>}
        {normalizedSearch === '' && (
          <section aria-labelledby="field-library-layout">
            <h4 id="field-library-layout" className="mb-2">{translate('Layout')}</h4>
            <div className="grid gap-1.5">
              <PaletteButton label={translate('Container')} icon={Grid2X2} onClick={onAddContainer} />
            </div>
          </section>
        )}

        {categories.map((category) => {
          const expanded = normalizedSearch !== '' || expandedCategories.has(category.key);
          return (
            <section key={category.key}  aria-labelledby={`field-library-${category.key}`}>
              <h4 id={`field-library-${category.key}`}>
                <Button variant="ghost"
                  type="button"
                  className="whitespace-normal flex w-full items-center justify-between gap-2"
                  aria-expanded={expanded}
                  aria-controls={`field-library-${category.key}-fields`}
                  onClick={() => setExpandedCategories((current) => {
                    const next = new Set(current);
                    if (next.has(category.key)) next.delete(category.key);
                    else next.add(category.key);
                    return next;
                  })}
                >
                  <span>{staticLabel(category.label, translate)}</span>
                  <span className="flex items-center gap-1.5">{category.fields.length}<ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-0" : "-rotate-90"} `} aria-hidden="true" /></span>
                </Button>
              </h4>
              {expanded && <div id={`field-library-${category.key}-fields`} className="grid grid-cols-2 gap-1.5 pb-2 sm:grid-cols-3">
                {category.fields.map(paletteButton)}
              </div>}
            </section>
          );
        })}

        {categories.length === 0 && <p>{translate('No fields match “{search}”.').replace('{search}', search.trim())}</p>}
      </div>
    </aside>
  );
}

function PaletteButton({ label, icon: Icon, favorite, favoriteLabel, onToggleFavorite, onClick, onDragStart, onDragEnd }: { label: string; icon: LucideIcon; favorite?: boolean; favoriteLabel?: string; onToggleFavorite?: () => void; onClick: () => void; onDragStart?: (event: React.DragEvent<HTMLButtonElement>) => void; onDragEnd?: () => void }) {
  return (
    <div className="flex min-w-0 transition-colors">
      <Button type="button" draggable={Boolean(onDragStart)} className="group flex min-w-0 flex-1 items-center gap-2" title={label} onClick={onClick} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <Icon className="h-4 w-4 shrink-0 " aria-hidden="true" /><span className="truncate">{label}</span>
      </Button>
      {onToggleFavorite && <ThemeIconButton variant="ghost" type="button" className="whitespace-normal grid shrink-0 place-items-center" aria-label={favoriteLabel} title={favoriteLabel} aria-pressed={favorite} onClick={onToggleFavorite}><Star className={`h-3.5 w-3.5 ${favorite ? "fill-current" : ""} `} aria-hidden="true" /></ThemeIconButton>}
    </div>
  );
}

function PreviewGroup({
  draggedFieldKey,
  draggedPaletteField,
  draggedGroupKey,
  group,
  isPage = false,
  pageAction,
  structuralEditing = true,
  onDragEnd,
  onDragStart,
  onDropField,
  onDropPalette,
  onAddPaletteField,
  onGroupDragStart,
  onGroupDragEnd,
  onGroupDrop,
  onSelect,
  onDuplicateField,
  onEdit,
  onRemoveField,
  onSetFieldWidth,
  onPointerStart,
  onPointerMove,
  onPointerEnd,
  onPointerCancel,
  moveTarget,
  moveHintId,
  onKeyboardMove,
  selection,
}: {
  draggedFieldKey?: string;
  draggedPaletteField?: PaletteField;
  draggedGroupKey?: string;
  group: FieldGroupDefinition;
  isPage?: boolean;
  pageAction?: React.ReactNode;
  structuralEditing?: boolean;
  selection?: FieldSelection;
  onDragEnd: () => void;
  onDragStart: (fieldKey: string) => void;
  onDropField: (fieldKey: string, groupKey: string, index: number) => void;
  onDropPalette: (field: PaletteField, groupKey: string, index: number) => void;
  onAddPaletteField: (groupKey: string) => void;
  onGroupDragStart: (groupKey: string) => void;
  onGroupDragEnd: () => void;
  onGroupDrop: (groupKey: string, targetGroupKey: string, targetIsPage: boolean, inside: boolean, after?: boolean) => void;
  onSelect: (selection: FieldSelection) => void;
  onDuplicateField: (fieldKey: string) => void;
  onEdit: (selection: FieldSelection) => void;
  onRemoveField: (fieldKey: string) => void;
  onSetFieldWidth: (fieldKey: string, width: FieldDefinition['general']['width']) => void;
  onPointerStart: (key: string, event: React.PointerEvent<HTMLElement>, kind?: FieldSelection['kind']) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerEnd: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  moveTarget?: FieldMoveTarget;
  moveHintId: string;
  onKeyboardMove: (selection: FieldSelection, event: React.KeyboardEvent<HTMLElement>) => void;
}) {
  const translate = useFieldTranslation();
  const activeDrag = Boolean(draggedFieldKey || draggedPaletteField || draggedGroupKey);
  return (
    <section
      data-group-key={group.key}
      className={isPage ? undefined : 'group/container relative'}
      onDragOver={(event) => { if (draggedGroupKey && draggedGroupKey !== group.key) event.preventDefault(); }}
      onDrop={(event) => {
        if (!draggedGroupKey || draggedGroupKey === group.key) return;
        event.preventDefault();
        event.stopPropagation();
        const header = (event.target as HTMLElement).closest<HTMLElement>('[data-group-drag-handle]');
        const rect = header?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
        onGroupDrop(draggedGroupKey, group.key, isPage, false, event.clientY >= rect.y + rect.height / 2);
      }}
    >
      {!isPage && (
        <div className="flex">
        {structuralEditing && <ThemeIconButton type="button" data-group-drag-handle={group.key} style={{ touchAction: 'none' }} aria-label={translate('Move {label}').replace('{label}', group.label)} aria-describedby={moveHintId} className="pointer-events-none absolute end-11 top-0 z-10 grid place-items-center opacity-0 group-hover/container:pointer-events-auto group-hover/container:opacity-100 group-focus-within/container:pointer-events-auto group-focus-within/container:opacity-100 [@media(pointer:coarse)]:pointer-events-auto [@media(pointer:coarse)]:opacity-100" onKeyDown={(event) => onKeyboardMove({ kind: 'group', key: group.key }, event)} onPointerDown={(event) => onPointerStart(group.key, event, 'group')} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerCancel} onLostPointerCapture={onPointerCancel} draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData(FIELD_GROUP_DRAG_TYPE, group.key); onGroupDragStart(group.key); }} onDragEnd={onGroupDragEnd}><GripVertical className="h-3.5 w-3.5" aria-hidden="true" /></ThemeIconButton>}
        <Button variant="ghost" type="button" className="whitespace-normal flex min-w-0 flex-1 items-center gap-1.5" onClick={() => onEdit({ kind: 'group', key: group.key })}>
          <Grid2X2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="truncate">{group.label || translate('Untitled container')}</span>
          {group.repeat && <span className="shrink-0">{translate('Repeater')}</span>}
          <span className="pointer-events-none absolute end-0 top-0 grid place-items-center opacity-0 group-hover/container:opacity-100 group-focus-within/container:opacity-100 [@media(pointer:coarse)]:opacity-100"><Settings2 className="h-3.5 w-3.5" aria-hidden="true" /></span>
        </Button>
        </div>
      )}
      {isPage && group.description && <p>{group.description}</p>}
      <div
        className="grid grid-cols-12 items-start gap-2"
        data-field-move-target={moveTarget?.parentKey === group.key ? moveTarget.position : undefined}
        data-layout-grid={group.key}
        onDragOver={(event) => { if (activeDrag) event.preventDefault(); }}
        onDrop={(event) => {
          if (draggedGroupKey && draggedGroupKey !== group.key) {
            event.preventDefault();
            event.stopPropagation();
            onGroupDrop(draggedGroupKey, group.key, isPage, true);
            return;
          }
          if (!activeDrag) return;
          event.preventDefault();
          if (draggedPaletteField) onDropPalette(draggedPaletteField, group.key, group.fields.length);
          else if (draggedFieldKey) onDropField(draggedFieldKey, group.key, group.fields.length);
        }}
      >
        {group.fields.filter((field) => !field.input.remove_field).map((field) => (
          <div
            draggable={structuralEditing}
            key={field.key}
            data-field-key={field.key}
            data-selected={selection?.kind === 'field' && selection.key === field.key || undefined}
            className={`@container/field-card group/field-card relative col-span-12 min-w-0 hover:z-20 focus-within:z-20  [@media(pointer:coarse)]:data-[selected]:z-20 sm:col-span-[var(--field-span)] ${draggedFieldKey === field.key ? "opacity-50" : ""} `}
            style={{ '--field-span': field.general.width } as React.CSSProperties}
            onFocusCapture={() => onSelect({ kind: 'field', key: field.key })}
            onDragEnd={onDragEnd}
            onDragOver={(event) => { if (activeDrag) event.preventDefault(); }}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData(FIELD_CARD_DRAG_TYPE, field.key);
              onDragStart(field.key);
            }}
            onPointerDown={(event) => onPointerStart(field.key, event)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerCancel} onLostPointerCapture={onPointerCancel}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('button, input, textarea, select')) return;
              onSelect({ kind: 'field', key: field.key });
            }}
            onDrop={(event) => {
              if (!activeDrag || draggedGroupKey) return;
              event.preventDefault();
              event.stopPropagation();
              const rect = event.currentTarget.getBoundingClientRect();
              const after = field.general.width < 12 ? event.clientX >= rect.x + rect.width / 2 : event.clientY >= rect.y + rect.height / 2;
              const index = group.fields.indexOf(field) + (after ? 1 : 0);
              if (draggedPaletteField) onDropPalette(draggedPaletteField, group.key, index);
              else if (draggedFieldKey) onDropField(draggedFieldKey, group.key, index);
            }}
          >
            <div className="relative w-full min-w-0">
              <div className={`grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 ${field.general.label_visibility === 'visible' ? '@xs/field-card:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]' : ''}`}>
                {field.general.label_visibility === 'visible' && <span className="block break-words">{field.general.label}{field.input.required && <span className="ml-1">*</span>}</span>}
                <div inert><FieldPreviewControl field={field} /></div>
                {field.general.description && <span className="col-span-full block min-w-0 [overflow-wrap:anywhere]">{field.general.description}</span>}
              </div>
              <ThemeIconButton data-field-settings={field.key} type="button" aria-label={translate('Settings for {label}').replace('{label}', field.general.label)} title={translate('Settings for {label}').replace('{label}', field.general.label)} className="pointer-events-none absolute end-0 top-0 opacity-0 group-hover/field-card:pointer-events-auto group-hover/field-card:opacity-100 group-focus-within/field-card:pointer-events-auto group-focus-within/field-card:opacity-100 [@media(pointer:coarse)]:pointer-events-auto [@media(pointer:coarse)]:opacity-100" onClick={() => onEdit({ kind: 'field', key: field.key })}><Settings2 className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>
            </div>
            {structuralEditing && <Card data-field-actions={field.key} className="pointer-events-none absolute end-0 top-full z-20 max-w-full opacity-0 group-hover/field-card:pointer-events-auto group-hover/field-card:opacity-100 group-focus-within/field-card:pointer-events-auto group-focus-within/field-card:opacity-100 [@media(pointer:coarse)]:group-data-[selected]/field-card:pointer-events-auto [@media(pointer:coarse)]:group-data-[selected]/field-card:opacity-100"><Flex wrap="wrap" justify="end" gap="1">
              <ThemeIconButton type="button" data-field-drag-handle={field.key} style={{ touchAction: 'none' }} aria-label={translate('Move {label}').replace('{label}', field.general.label)} aria-describedby={moveHintId} className="cursor-grab" title={translate('Drag field')} onClick={() => onSelect({ kind: 'field', key: field.key })} onKeyDown={(event) => onKeyboardMove({ kind: 'field', key: field.key }, event)}><GripVertical className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>
              <ThemeIconButton type="button" aria-label={translate('Duplicate {label}').replace('{label}', field.general.label)} title={translate('Duplicate')} onClick={() => onDuplicateField(field.key)}><Copy className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>
              <ThemeIconButton type="button" color="red" aria-label={translate('Delete {label}').replace('{label}', field.general.label)} title={translate('Delete')} onClick={() => onRemoveField(field.key)}><Trash2 className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>
              <FieldResizeHandle field={field} onChange={(width) => onSetFieldWidth(field.key, width)} />
            </Flex></Card>}
          </div>
        ))}
        {(structuralEditing || pageAction) && (
          <div className="group/page-actions relative col-span-12 flex min-w-0 items-start gap-2">
          {structuralEditing && <Button variant="ghost"
            type="button"
            className="min-w-0 flex-1"
            aria-label={translate('Add field to this page')}
            onClick={() => onAddPaletteField(group.key)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> {translate('Add field here')}</Button>}
          {pageAction && <div data-page-actions={group.key} className="pointer-events-none absolute end-0 top-0 z-10 flex opacity-0 group-hover/page-actions:pointer-events-auto group-hover/page-actions:opacity-100 group-focus-within/page-actions:pointer-events-auto group-focus-within/page-actions:opacity-100 [@media(pointer:coarse)]:pointer-events-auto [@media(pointer:coarse)]:opacity-100">{pageAction}</div>}
          </div>
        )}
      </div>
      {group.groups.length > 0 && <div className="mx-2 mb-2 grid gap-2">{group.groups.map((child) => <PreviewGroup key={child.key} group={child} structuralEditing={structuralEditing} draggedFieldKey={draggedFieldKey} draggedPaletteField={draggedPaletteField} draggedGroupKey={draggedGroupKey} selection={selection} moveTarget={moveTarget} moveHintId={moveHintId} onKeyboardMove={onKeyboardMove} onDragEnd={onDragEnd} onDragStart={onDragStart} onDropField={onDropField} onDropPalette={onDropPalette} onAddPaletteField={onAddPaletteField} onGroupDragStart={onGroupDragStart} onGroupDragEnd={onGroupDragEnd} onGroupDrop={onGroupDrop} onSelect={onSelect} onDuplicateField={onDuplicateField} onEdit={onEdit} onRemoveField={onRemoveField} onSetFieldWidth={onSetFieldWidth} onPointerStart={onPointerStart} onPointerMove={onPointerMove} onPointerEnd={onPointerEnd} onPointerCancel={onPointerCancel} />)}</div>}
    </section>
  );
}

function FieldResizeHandle({ field, onChange }: { field: FieldDefinition; onChange: (width: FieldDefinition['general']['width']) => void }) {
  const translate = useFieldTranslation();
  const widths = fieldWidths;
  const drag = useRef<{ startX: number; startWidth: FieldDefinition['general']['width']; gridWidth: number; pointerId: number } | null>(null);
  const currentIndex = Math.max(0, widths.indexOf(field.general.width));
  const begin = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.focus();
    const fieldElement = event.currentTarget.closest<HTMLElement>('[data-field-key]');
    const gridElement = fieldElement?.closest<HTMLElement>('[data-layout-grid]');
    const gridWidth = gridElement?.getBoundingClientRect().width ?? fieldElement?.getBoundingClientRect().width ?? 1;
    drag.current = { startX: event.clientX, startWidth: field.general.width, gridWidth, pointerId: event.pointerId };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { drag.current = null; }
  };
  const move = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const width = fieldWidthAfterDrag(state.startWidth, event.clientX - state.startX, state.gridWidth);
    if (width !== field.general.width) onChange(width);
  };
  const end = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const cancel = (event: React.PointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (state?.pointerId !== event.pointerId) return;
    onChange(state.startWidth);
    end(event);
  };
  const keyboard = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && drag.current) {
      event.preventDefault();
      const state = drag.current;
      drag.current = null;
      onChange(state.startWidth);
      if (event.currentTarget.hasPointerCapture(state.pointerId)) event.currentTarget.releasePointerCapture(state.pointerId);
      return;
    }
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : event.key === 'Home' ? -currentIndex : event.key === 'End' ? widths.length - 1 - currentIndex : 0;
    if (!direction) return;
    event.preventDefault();
    onChange(widths[Math.max(0, Math.min(widths.length - 1, currentIndex + direction))]);
  };
  const props = { onPointerDown: begin, onPointerMove: move, onPointerUp: end, onPointerCancel: cancel, onLostPointerCapture: cancel, onKeyDown: keyboard, role: 'slider' as const, tabIndex: 0, 'aria-valuemin': widths[0], 'aria-valuemax': widths[widths.length - 1], 'aria-valuenow': field.general.width, 'aria-label': translate('Resize {label}').replace('{label}', field.general.label), title: translate('Resize {label}').replace('{label}', field.general.label), style: { touchAction: 'none' } };
  return <ThemeIconButton type="button" {...props} className="shrink-0 cursor-ew-resize" aria-orientation="horizontal"><MoveHorizontal className="h-4 w-4" aria-hidden="true" /></ThemeIconButton>;
}

function FieldPreviewControl({ field }: { field: FieldDefinition }) {
  const translate = useFieldTranslation();
  const label = field.general.placeholder || previewLabel(field, translate);
  const options = field.options?.enabled === false || !['custom', 'entries'].includes(field.options?.type ?? '') ? [] : field.options?.entries?.slice(0, 2) ?? [];
  const choices = options.length ? options.map((option) => option.label) : [translate('Option one'), translate('Option two')];
  if (field.field_type === 'month') return <Input type="month" aria-label={field.general.label} title={translate('Month')} readOnly tabIndex={-1} />;
  if (field.general.render_type === 'searchable_multiselect') {
    return <Flex direction="column" gap="2"><Input placeholder={translate('Search options')} readOnly tabIndex={-1}><TextField.Slot><Search size={16} aria-hidden="true" /></TextField.Slot></Input>{choices.map((choice, index) => <Text as="label" key={index}><Flex align="center" gap="2"><Checkbox checked={false} tabIndex={-1} />{choice}</Flex></Text>)}</Flex>;
  }
  if (field.field_type === 'textarea') return <Textarea aria-label={field.general.label} placeholder={label} rows={field.general.size === 'large' ? 8 : field.general.size === 'small' ? 3 : 5} readOnly tabIndex={-1} />;
  if (field.field_type === 'select') return <Select.Root><Select.Trigger aria-label={field.general.label} placeholder={label} tabIndex={-1} /><Select.Content>{choices.map((choice, index) => <Select.Item key={index} value={String(index)}>{choice}</Select.Item>)}</Select.Content></Select.Root>;
  if (field.field_type === 'radio') return <RadioGroup.Root>{choices.map((choice, index) => <RadioGroup.Item key={index} value={String(index)} tabIndex={-1}>{choice}</RadioGroup.Item>)}</RadioGroup.Root>;
  if (field.field_type === 'checkbox') return <Flex direction="column" gap="2">{choices.map((choice, index) => <Text as="label" key={index}><Flex align="center" gap="2"><Checkbox checked={false} tabIndex={-1} />{choice}</Flex></Text>)}</Flex>;
  if (field.field_type === 'toggle') return <Flex align="center" gap="2"><Switch checked={false} tabIndex={-1} />{translate('No')}</Flex>;
  if (field.field_type === 'file') return <Button type="button" variant="surface" tabIndex={-1}><FileUp size={16} aria-hidden="true" />{translate('Choose a file')}</Button>;
  if (field.field_type === 'hidden') return <Flex align="center" gap="2"><EyeOff size={16} aria-hidden="true" />{translate('Not shown to respondents')}</Flex>;
  return <Input aria-label={field.general.label} placeholder={label} readOnly tabIndex={-1} />;
}

function GroupInspector({ group, identityLocked, isPage, onChange }: { group: FieldGroupDefinition; identityLocked: boolean; isPage: boolean; onChange: (group: FieldGroupDefinition) => void }) {
  const translate = useFieldTranslation();
  const columnLayout = directFieldColumnLayout(group);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
        <Control label={isPage ? translate('Page label') : translate('Container label')} htmlFor="group-label" hint={identityLocked ? translate('The inherited layout identity remains unchanged.') : undefined}><Input id="group-label" value={group.label} maxLength={160} onChange={(event) => onChange({ ...group, label: event.target.value, step: group.step ? { ...group.step, label: event.target.value } : group.step })} /></Control>
        <Control label={translate('Field columns')} htmlFor="group-columns" hint={translate('Sets the grid width of fields directly inside this page or container.')}>
          <Select.Root value={String(columnLayout)} onValueChange={(selectedValue) => onChange(groupWithColumnLayout(group, Number(selectedValue) as 1 | 2 | 3))}><Select.Trigger id="group-columns" placeholder={translate('Select an available field')} /><Select.Content>
            {columnLayout === 'custom' && <Select.Item value="custom" disabled>{translate('Custom widths')}</Select.Item>}
            <Select.Item value="1">{translate('1 column')}</Select.Item>
            <Select.Item value="2">{translate('2 columns')}</Select.Item>
            <Select.Item value="3">{translate('3 columns')}</Select.Item>
          </Select.Content></Select.Root>
        </Control>
        <div className="sm:col-span-2"><Control label={translate('Description')} htmlFor="group-description"><Textarea id="group-description"  rows={2} maxLength={1000} value={group.description} onChange={(event) => onChange({ ...group, description: event.target.value })} /></Control></div>
        <p className="sm:col-span-2">{isPage ? translate('Pages define navigation steps and cannot repeat.') : translate('Containers group related fields and may repeat as one unit.')}</p>
        {!isPage && <div className="sm:col-span-2"><RepeatSettings label={translate('Repeat this container')} disabled={identityLocked || Boolean(group.step)} repeat={group.repeat} onChange={(repeat) => onChange({ ...group, repeat })} /></div>}
    </div>
  );
}

function FieldInspector({ field, allFields, identityLocked, onChange }: { field: FieldDefinition; allFields: readonly FieldDefinition[]; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const [tab, setTab] = useState<InspectorTab>('general');
  return (
    <div>
      <Tabs value={tab} onValueChange={(next) => setTab(next as InspectorTab)}>
        <SettingsTabs />
      {tabs.map((item) => <TabsContent key={item.key} value={item.key} className="space-y-2" forceMount hidden={tab !== item.key}>
        {tab === item.key && <>
        {item.key === 'general' && <GeneralSettings field={field} identityLocked={identityLocked} onChange={onChange} />}
        {item.key === 'display' && <DisplaySettings field={field} onChange={onChange} />}
        {item.key === 'input' && <InputSettings field={field} onChange={onChange} />}
        {item.key === 'populate' && <PopulateSettings field={field} fields={allFields} onChange={onChange} />}
        {item.key === 'suggestions' && <SuggestionSettings field={field} fields={allFields} onChange={onChange} />}
        {item.key === 'conditions' && <ConditionSettings field={field} fields={allFields} onChange={onChange} />}
        </>}
      </TabsContent>)}
      </Tabs>
    </div>
  );
}

function GeneralSettings({ field, identityLocked, onChange }: { field: FieldDefinition; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const translate = useFieldTranslation();
  return <SettingsSection>
    <Control label={translate('Field label')} htmlFor="field-label"><Input id="field-label" value={field.general.label} maxLength={160} onChange={(event) => onChange({ ...field, general: { ...field.general, label: event.target.value } })} /></Control>
    <Control label={translate('Field type')} htmlFor="field-type" hint={identityLocked ? translate('Defined by the base schema so stored values remain compatible.') : undefined}>
      <Select.Root disabled={identityLocked} value={field.field_type} onValueChange={(selectedValue) => onChange(fieldWithType(field, selectedValue as FieldDefinition['field_type']))}><Select.Trigger id="field-type" placeholder={translate('Select an available field')} /><Select.Content>
        {fieldTypes.map((type) => <Select.Item key={type} value={type}>{staticLabel(type, translate)}</Select.Item>)}
      </Select.Content></Select.Root>
    </Control>
    <Control label={translate('Presentation')} htmlFor="render-type"><Select.Root value={field.general.render_type} onValueChange={(selectedValue) => onChange({ ...field, general: { ...field.general, render_type: selectedValue as FieldDefinition['general']['render_type'] } })}><Select.Trigger id="render-type" placeholder={translate('Select an available field')} /><Select.Content>{renderTypesForFieldType(field.field_type).map((renderType) => <Select.Item key={renderType} value={renderType}>{staticLabel(renderType, translate)}</Select.Item>)}</Select.Content></Select.Root></Control>

    <div className="sm:col-span-2"><RepeatSettings label={translate('Repeat this field')} disabled={identityLocked} repeat={field.repeat} onChange={(repeat) => onChange({ ...field, repeat })} /></div>
    <div className="sm:col-span-2"><Control label={translate('Description')} htmlFor="field-description"><Textarea id="field-description"  rows={2} value={field.general.description} maxLength={1000} onChange={(event) => onChange({ ...field, general: { ...field.general, description: event.target.value } })} /></Control></div>
  </SettingsSection>;
}

function RepeatSettings({ label, onChange, repeat, disabled = false }: { disabled?: boolean; label: string; repeat: FieldDefinition['repeat']; onChange: (repeat: FieldDefinition['repeat']) => void }) {
  const translate = useFieldTranslation();
  const enabled = repeat !== undefined;
  const value = repeat ?? { minimum_items: 1, initial_items: 1, maximum_items: 10 };
  return (
    <fieldset disabled={disabled} className="pt-4">
      <legend className="sr-only">{translate('Repeater')}</legend>
      <Check label={label} checked={enabled} onChange={(checked) => onChange(checked ? value : undefined)} />
      {enabled && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Control label={translate('Minimum')} htmlFor="repeat-minimum"><Input id="repeat-minimum" type="number" min={0} max={100} value={value.minimum_items} onChange={(event) => { const minimum = boundedInteger(event.target.value); onChange({ minimum_items: minimum, initial_items: Math.max(minimum, value.initial_items), maximum_items: Math.max(minimum, value.maximum_items) }); }} /></Control>
          <Control label={translate('Initially shown')} htmlFor="repeat-initial"><Input id="repeat-initial" type="number" min={value.minimum_items} max={value.maximum_items} value={value.initial_items} onChange={(event) => onChange({ ...value, initial_items: Math.max(value.minimum_items, Math.min(value.maximum_items, boundedInteger(event.target.value))) })} /></Control>
          <Control label={translate('Maximum')} htmlFor="repeat-maximum"><Input id="repeat-maximum" type="number" min={value.initial_items} max={100} value={value.maximum_items} onChange={(event) => onChange({ ...value, maximum_items: Math.max(value.initial_items, boundedInteger(event.target.value)) })} /></Control>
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
  const translate = useFieldTranslation();
  const supportsPlaceholder = !['checkbox', 'toggle', 'file', 'hidden', 'date', 'month', 'datetime'].includes(field.field_type);
  const addAudienceRuleRef = useRef<HTMLButtonElement>(null);
  return <div className="space-y-2">
    <SettingsSection>
    {supportsPlaceholder && <Control label={translate('Placeholder')} htmlFor="field-placeholder"><Input id="field-placeholder" value={field.general.placeholder} maxLength={300} onChange={(event) => onChange({ ...field, general: { ...field.general, placeholder: event.target.value } })} /></Control>}
    <Control label={translate('Description placement')} htmlFor="description-placement"><Select.Root value={field.general.description_placement} onValueChange={(selectedValue) => onChange({ ...field, general: { ...field.general, description_placement: selectedValue as 'before' | 'after' } })}><Select.Trigger id="description-placement" placeholder={translate('Select an available field')} /><Select.Content><Select.Item value="after">{translate('Below field')}</Select.Item><Select.Item value="before">{translate('Above field')}</Select.Item></Select.Content></Select.Root></Control>
    <Control label={translate('Field size')} htmlFor="field-size"><Select.Root value={field.general.size} onValueChange={(selectedValue) => onChange({ ...field, general: { ...field.general, size: selectedValue as 'small' | 'medium' | 'large' } })}><Select.Trigger id="field-size" placeholder={translate('Select an available field')} /><Select.Content><Select.Item value="small">{translate('Small')}</Select.Item><Select.Item value="medium">{translate('Medium')}</Select.Item><Select.Item value="large">{translate('Large')}</Select.Item></Select.Content></Select.Root></Control>
    <Control label={translate('Grid width')} htmlFor="field-width"><Select.Root value={String(field.general.width)} onValueChange={(selectedValue) => onChange({ ...field, general: { ...field.general, width: Number(selectedValue) as FieldDefinition['general']['width'] } })}><Select.Trigger id="field-width" placeholder={translate('Select an available field')} /><Select.Content>{[3, 4, 6, 8, 9, 12].map((width) => <Select.Item key={width} value={String(width)}>{width}/12</Select.Item>)}</Select.Content></Select.Root></Control>
    </SettingsSection>
    <SettingsSection><Check label={translate('Hide field label')} checked={field.general.label_visibility === 'hidden'} onChange={(checked) => onChange({ ...field, general: { ...field.general, label_visibility: checked ? 'hidden' : 'visible' } })} /></SettingsSection>
    <SettingsSection><Check label={translate('Start on a new row')} checked={field.general.break_before} onChange={(checked) => onChange({ ...field, general: { ...field.general, break_before: checked } })} /></SettingsSection>
    <fieldset>
      <legend className="mb-2">{translate('Audience visibility')}</legend>
      <p>{translate('Role, Member Type, and User Membership rules use the shared condition processor at render and access boundaries.')}</p>
      <Button ref={addAudienceRuleRef} type="button" variant="outline" className="mt-3" onClick={() => onChange({ ...field, visibility: [...field.visibility, { audience: 'role', values: [], access: 'editable' }] })}>{translate('Add audience rule')}</Button>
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
  const translate = useFieldTranslation();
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
    <fieldset className="mt-3">
      <legend>{translate('Audience rule {number}').replace('{number}', String(ruleNumber))}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block" htmlFor={audienceId}>
          {translate('Audience')}<Select.Root value={rule.audience} onValueChange={(selectedValue) => onAudienceChange(selectedValue as FieldVisibilityRule['audience'])}><Select.Trigger id={audienceId} aria-label={translate('Audience for rule {number}').replace('{number}', String(ruleNumber))} placeholder={translate('Select an available field')} /><Select.Content>
            <Select.Item value="role">{translate('Role')}</Select.Item>
            <Select.Item value="member_type">{translate('Member Type')}</Select.Item>
            <Select.Item value="user_membership">{translate('User Membership')}</Select.Item>
          </Select.Content></Select.Root>
        </label>
        <label className="block" htmlFor={accessId}>
          {translate('Access')}<Select.Root value={rule.access} onValueChange={(selectedValue) => onAccessChange(selectedValue as FieldVisibilityRule['access'])}><Select.Trigger id={accessId} aria-label={translate('Access for rule {number}').replace('{number}', String(ruleNumber))} placeholder={translate('Select an available field')} /><Select.Content>
            <Select.Item value="editable">{translate('Editable')}</Select.Item>
            <Select.Item value="read_only">{translate('Read only')}</Select.Item>
            <Select.Item value="redacted">{translate('Redacted')}</Select.Item>
            <Select.Item value="hidden">{translate('Hidden')}</Select.Item>
          </Select.Content></Select.Root>
        </label>
        <label className="block sm:col-span-2" htmlFor={valuesId}>
          {translate('Values')}<Input id={valuesId}
             aria-label={translate('Values for rule {number}').replace('{number}', String(ruleNumber))}
             aria-describedby={valuesHintId}
             className="mt-1"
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
          <span id={valuesHintId} className="mt-1 block">
            {translate('Separate multiple values with commas.')}</span>
        </label>
      </div>
      <Button type="button"
        size="2"
        variant="ghost"
        className="mt-2"
        aria-label={translate('Remove audience rule {number}').replace('{number}', String(ruleNumber))}
        onClick={onRemove}
      >
        {translate('Remove audience rule')}</Button>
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
  const translate = useFieldTranslation();
  const setInput = (key: keyof FieldDefinition['input'], value: FieldDefinition['input'][typeof key]) => onChange({ ...field, input: { ...field.input, [key]: value } });
  const supportsMask = ['text', 'email', 'phone', 'url', 'password'].includes(field.field_type);
  return <div className="space-y-2">
    <SettingsSection><Check label={translate('Required')} checked={field.input.required} onChange={(value) => setInput('required', value)} /></SettingsSection>
    {supportsMask && <SettingsSection><Control label={translate('Input mask')} htmlFor="input-mask"><Input id="input-mask" value={field.input.mask} maxLength={160} aria-describedby="input-mask-help" onChange={(event) => setInput('mask', event.target.value)} /><p id="input-mask-help" className="mt-1">{translate('Use 9 for digits, A for letters, * for letters or digits; escape literals with a backslash. Presets: currency, percentage, time.')}</p></Control></SettingsSection>}
    <SettingsSection><Check label={translate('Read only')} checked={field.input.read_only} onChange={(value) => setInput('read_only', value)} /></SettingsSection>
    {supportsMask && <SettingsSection hint={translate('Password storage is unavailable for this form.')}><Check label={translate('Password entry')} checked={field.input.password} disabled={!field.input.password} onChange={(value) => setInput('password', value)} /></SettingsSection>}
    <SettingsSection>
      <Control label={translate('Edit lock')} htmlFor="edit-lock"><Select.Root value={field.input.edit_lock} onValueChange={(selectedValue) => { const input = { ...field.input, edit_lock: selectedValue as FieldDefinition['input']['edit_lock'] }; if (input.edit_lock === 'timed') input.edit_lock_seconds = input.edit_lock_seconds ?? 3600; else delete input.edit_lock_seconds; onChange({ ...field, input }); }}><Select.Trigger id="edit-lock" placeholder={translate('Select an available field')} /><Select.Content><Select.Item value="none">{translate('No lock')}</Select.Item><Select.Item value="after_first_save">{translate('Lock after first save')}</Select.Item><Select.Item value="timed">{translate('Timed lock')}</Select.Item></Select.Content></Select.Root></Control>
      {field.input.edit_lock === 'timed' && <SettingsSection><Control label={translate('Editable for')} htmlFor="edit-lock-seconds" hint={translate('Seconds after the first saved value.')}><Input id="edit-lock-seconds" type="number" min={1} max={31_536_000} value={field.input.edit_lock_seconds ?? 3600} onChange={(event) => setInput('edit_lock_seconds', Number(event.target.value))} /></Control></SettingsSection>}
    </SettingsSection>
    <SettingsSection><Check label={translate('Redact stored value')} checked={field.input.redact} onChange={(value) => setInput('redact', value)} /></SettingsSection>
    <SettingsSection hint={translate('Moderation is unavailable for this form.')}><Check label={translate('Require moderation')} checked={field.input.moderation} disabled={!field.input.moderation} onChange={(value) => setInput('moderation', value)} /></SettingsSection>
    <SettingsSection><Check label={translate('Remove field from forms')} checked={field.input.remove_field} onChange={(value) => setInput('remove_field', value)} /></SettingsSection>
  </div>;
}

function PopulateSettings({ field, fields, onChange }: { field: FieldDefinition; fields: readonly FieldDefinition[]; onChange: (field: FieldDefinition) => void }) {
  const translate = useFieldTranslation();
  const optionField = ['select', 'radio', 'checkbox'].includes(field.field_type);
  return <div className="space-y-2">
    <SettingsSection label={translate('Default value')} hint={translate('Used when the field has no value. Disabled settings are kept.')} enabled={field.default !== undefined && field.default.enabled !== false} onEnabledChange={(enabled) => onChange({ ...field, default: { ...(field.default ?? { type: 'custom', value: '' }), enabled } })}>
      <DefaultValueEditor fieldType={field.field_type} value={field.default ?? { type: 'custom', value: '' }} fields={fields} excludeFieldKey={field.key} onChange={(source) => onChange({ ...field, default: source })} />
    </SettingsSection>
    {optionField && <SettingsSection label={translate('Options')} hint={translate('Supply the choices users can select. Disabled settings are kept.')} enabled={field.options?.enabled !== false} onEnabledChange={(enabled) => onChange({ ...field, options: { ...(field.options ?? { type: 'entries', entries: [] }), enabled } })}>
      <ValueSourceEditor prefix="option-source" value={field.options ?? { type: 'entries', entries: [] }} fields={fields.filter((candidate) => ['select', 'radio', 'checkbox'].includes(candidate.field_type))} excludeFieldKey={field.key} onChange={(options) => onChange({ ...field, options })} />
    </SettingsSection>}
  </div>;
}

function SuggestionSettings({ field, fields, onChange }: { field: FieldDefinition; fields: readonly FieldDefinition[]; onChange: (field: FieldDefinition) => void }) {
  const translate = useFieldTranslation();
  if (['toggle', 'file', 'hidden', 'password'].includes(field.field_type)) return <p>{translate('Suggestions do not apply to this field type.')}</p>;
  const suggestions = field.suggestions ?? { enabled: false, mode: 'suggest' as const, source: { type: 'entries' as const, entries: [] }, mappings: [] };
  const targets = fields.filter((candidate) => candidate.key !== field.key);
  return <SettingsSection label={translate('Enable suggestions')} hint={translate('Suggestions require a host with a suggestion provider. Keep configuration disabled until one is available.')} enabled={suggestions.enabled} onEnabledChange={(enabled) => onChange({ ...field, suggestions: { ...suggestions, enabled } })}>
    <Control label={translate('Behavior')} htmlFor="suggestion-mode"><Select.Root value={suggestions.mode} onValueChange={(selectedValue) => onChange({ ...field, suggestions: { ...suggestions, mode: selectedValue as 'suggest' | 'auto_fill' } })}><Select.Trigger id="suggestion-mode" placeholder={translate('Select an available field')} /><Select.Content><Select.Item value="suggest">{translate('Suggest values')}</Select.Item><Select.Item value="auto_fill">{translate('Auto-fill mapped fields')}</Select.Item></Select.Content></Select.Root></Control>
    <ValueSourceEditor prefix="suggestion-source" value={suggestions.source} fields={fields} excludeFieldKey={field.key} onChange={(source) => onChange({ ...field, suggestions: { ...suggestions, source } })} />
    {suggestions.mode === 'auto_fill' && <SettingsSection label={translate('Field mappings')} hint={translate('Disabled mappings are kept and do not fill values.')}>
      {suggestions.mappings.map((mapping, index) => <SettingsSection key={index} label={translate('Mapping {number}').replace('{number}', String(index + 1))} enabled={mapping.enabled !== false} onEnabledChange={(enabled) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, enabled } : item) } })}>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <Control label={translate('Provider field')} htmlFor={`mapping-source-${index}`}><Input id={`mapping-source-${index}`}  maxLength={100} value={mapping.source_field} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, source_field: event.target.value } : item) } })} /></Control>
          <Control label={translate('Target field')} htmlFor={`mapping-target-${index}`}><Select.Root value={mapping.target_field_key} onValueChange={(selectedValue) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, target_field_key: selectedValue } : item) } })}><Select.Trigger id={`mapping-target-${index}`} placeholder={translate('Select an available field')} /><Select.Content>{!targets.some((item) => item.key === mapping.target_field_key) && <Select.Item value={mapping.target_field_key || '@unavailable'} disabled>{translate('Select an available field')}</Select.Item>}{targets.map((item) => <Select.Item key={item.key} value={item.key}>{item.general.label}</Select.Item>)}</Select.Content></Select.Root></Control>
        </div>
        <Button type="button" variant="ghost"  onClick={() => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.filter((_, itemIndex) => itemIndex !== index) } })}>{translate('Remove mapping')}</Button>
      </SettingsSection>)}
      <Button type="button" variant="outline"  disabled={!targets.length || suggestions.mappings.length >= fieldSchemaLimits.mappings} onClick={() => { const target = targets[0]; if (target) onChange({ ...field, suggestions: { ...suggestions, mappings: [...suggestions.mappings, { source_field: 'value', target_field_key: target.key }] } }); }}>{translate('+ Add mapping')}</Button>
    </SettingsSection>}
  </SettingsSection>;
}

function ConditionSettings({ field, fields, onChange }: { field: FieldDefinition; fields: readonly FieldDefinition[]; onChange: (field: FieldDefinition) => void }) {
  const translate = useFieldTranslation();
  const candidates = fields.filter((candidate) => candidate.key !== field.key);
  const enabled = field.conditions_enabled ?? field.conditions.length > 0;
  const addCondition = () => {
    const source = candidates[0];
    if (!source || field.conditions.length >= fieldSchemaLimits.conditions) return;
    let suffix = 1;
    while (field.conditions.some((condition) => condition.key === `condition_${suffix}`)) suffix++;
    const condition: FieldCondition = { key: `condition_${suffix}`, enabled: true, match: 'all', rules: [{ field_key: source.key, operator: 'equals', value: '' }], impacts: [{ setting: 'display.visible', value: true }] };
    onChange({ ...field, conditions_enabled: true, conditions: [...field.conditions, condition] });
  };
  return <SettingsSection label={translate('Enable conditions')} hint={translate('Apply field settings when all or any rules match. Disabled conditions are kept.')} enabled={enabled} onEnabledChange={(active) => {
    if (active && !field.conditions.length) addCondition();
    else onChange({ ...field, conditions_enabled: active });
  }} disabled={!candidates.length && !enabled}>
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 >{translate('Conditional actions')}</h3><Button type="button" variant="outline"  disabled={!candidates.length || field.conditions.length >= fieldSchemaLimits.conditions} onClick={addCondition}>{translate('Add condition')}</Button></div>
    {field.conditions.map((condition, index) => <ConditionEditor key={condition.key} condition={condition} number={index + 1} fields={candidates} onChange={(next) => onChange({ ...field, conditions: field.conditions.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={() => onChange({ ...field, conditions: field.conditions.filter((_, itemIndex) => itemIndex !== index) })} />)}
  </SettingsSection>;
}

function ConditionEditor({ condition, number, fields, onChange, onRemove }: { number: number; condition: FieldCondition; fields: readonly FieldDefinition[]; onChange: (condition: FieldCondition) => void; onRemove: () => void }) {
  const translate = useFieldTranslation();
  return <SettingsSection label={translate('Condition {number}').replace('{number}', String(number))} enabled={condition.enabled !== false} onEnabledChange={(enabled) => onChange({ ...condition, enabled })} actions={<Button type="button" variant="ghost"  onClick={onRemove}>{translate('Remove')}</Button>}>
    <div className="flex flex-wrap items-center gap-2"><Select.Root value={condition.match} onValueChange={(selectedValue) => onChange({ ...condition, match: selectedValue as 'all' | 'any' })}><Select.Trigger aria-label={translate('Rule matching')} placeholder={translate('Select an available field')} /><Select.Content><Select.Item value="all">{translate('Match all rules')}</Select.Item><Select.Item value="any">{translate('Match any rule')}</Select.Item></Select.Content></Select.Root></div>
    <div className="space-y-2">{condition.impacts.map((impact, index) => <ImpactEditor key={`${condition.key}-impact-${index}`} impact={impact} onChange={(next) => onChange({ ...condition, impacts: condition.impacts.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={condition.impacts.length > 1 ? () => onChange({ ...condition, impacts: condition.impacts.filter((_, itemIndex) => itemIndex !== index) }) : undefined} />)}</div>
    <Button variant="ghost" type="button" className="whitespace-normal mt-2" disabled={condition.impacts.length >= fieldSchemaLimits.impacts} onClick={() => onChange({ ...condition, impacts: [...condition.impacts, { setting: 'display.visible', value: true }] })}>{translate('+ Add action')}</Button>
    <div className="space-y-2">{condition.rules.map((rule, index) => <RuleEditor key={`${condition.key}-rule-${index}`} rule={rule} fields={fields} onChange={(next) => onChange({ ...condition, rules: condition.rules.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={condition.rules.length > 1 ? () => onChange({ ...condition, rules: condition.rules.filter((_, itemIndex) => itemIndex !== index) }) : undefined} />)}</div>
    <Button variant="ghost" type="button" className="whitespace-normal mt-2" disabled={!fields.length || condition.rules.length >= fieldSchemaLimits.rules} onClick={() => onChange({ ...condition, rules: [...condition.rules, { field_key: fields[0]!.key, operator: 'equals', value: '' }] })}>{translate('+ Add rule')}</Button>
    <div className="my-3" />

  </SettingsSection>;
}

function RuleEditor({ rule, fields, onChange, onRemove }: { rule: FieldCondition['rules'][number]; fields: readonly FieldDefinition[]; onChange: (rule: FieldCondition['rules'][number]) => void; onRemove?: () => void }) {
  const translate = useFieldTranslation();
  return <div className="flex min-w-0 flex-wrap items-start gap-2 [&>*]:min-w-0 [&>*]:flex-[1_1_8rem]"><Select.Root value={rule.field_key} onValueChange={(selectedValue) => onChange({ ...rule, field_key: selectedValue })}><Select.Trigger aria-label={translate('Source field')} placeholder={translate('Select an available field')} /><Select.Content>{fields.map((item) => <Select.Item key={item.key} value={item.key}>{item.general.label}</Select.Item>)}</Select.Content></Select.Root><Select.Root value={rule.operator} onValueChange={(selectedValue) => onChange({ ...rule, operator: selectedValue as ConditionOperator, ...(['is_empty', 'is_not_empty'].includes(selectedValue) ? { value: undefined } : { value: rule.value ?? '' }) })}><Select.Trigger aria-label={translate('Operator')} placeholder={translate('Select an available field')} /><Select.Content>{conditionOperators.map((operator) => <Select.Item key={operator} value={operator}>{staticLabel(operator, translate)}</Select.Item>)}</Select.Content></Select.Root>{!['is_empty', 'is_not_empty'].includes(rule.operator) && <Input aria-label={translate('Matching value')} value={Array.isArray(rule.value) ? rule.value.join(', ') : String(rule.value ?? '')} onChange={(event) => onChange({ ...rule, value: parseConditionValue(rule.operator, event.target.value) })} />}{onRemove && <Button variant="ghost" type="button" className="whitespace-normal max-w-full shrink-0" onClick={onRemove}>{translate('Remove rule')}</Button>}</div>;
}

function ImpactEditor({ impact, onChange, onRemove }: { impact: FieldCondition['impacts'][number]; onChange: (impact: FieldCondition['impacts'][number]) => void; onRemove?: () => void }) {
  const translate = useFieldTranslation();
  return <div className="flex min-w-0 flex-wrap items-start gap-2 [&>*]:min-w-0 [&>*]:flex-[1_1_8rem]"><Select.Root value={impact.setting} onValueChange={(selectedValue) => onChange(defaultImpact(selectedValue as FieldSettingPath))}><Select.Trigger aria-label={translate('Setting to change')} placeholder={translate('Select an available field')} /><Select.Content>{fieldSettingPaths.map((setting) => <Select.Item key={setting} value={setting}>{staticLabel(setting, translate)}</Select.Item>)}</Select.Content></Select.Root><ImpactValueEditor impact={impact} onChange={onChange} />{onRemove && <Button variant="ghost" type="button" className="whitespace-normal max-w-full shrink-0" onClick={onRemove}>{translate('Remove action')}</Button>}</div>;
}

function ValueSourceEditor({ value, onChange, compact = false, fields = [], excludeFieldKey, prefix = compact ? 'default-source' : 'value-source' }: { value: FieldSource; onChange: (source: FieldSource) => void; compact?: boolean; fields?: readonly FieldDefinition[]; excludeFieldKey?: string; prefix?: string }) {
  const translate = useFieldTranslation();
  const savedSourceId = useId();
  const [savedSourceOpen, setSavedSourceOpen] = useState(false);
  const candidates = fields.filter((field) => field.key !== excludeFieldKey);
  const queryActive = value.type === 'query' || value.type === 'database';
  const entriesActive = value.type === 'entries' || (value.type === 'custom' && !compact);
  return <div className="space-y-3">
    <Control label={translate('Source')} htmlFor={`${prefix}-type`}><Select.Root value={value.type} onValueChange={(selectedValue) => { const type = selectedValue as FieldSourceKind; onChange({ ...value, type, ...((type === 'custom' || type === 'entries') && !value.entries && !compact ? { entries: [] } : {}), ...(type === 'delegate' && !value.delegate_field_key && candidates[0] ? { delegate_field_key: candidates[0].key } : {}), ...((type === 'query' || type === 'database') && !value.query ? { provider_key: 'core.content', query: { resource: 'published_posts', label_field: 'title', value_field: 'id', search_field: 'title', limit: 20 } } : {}) }); }}><Select.Trigger id={`${prefix}-type`} placeholder={translate('Select an available field')} /><Select.Content>{(['custom', 'entries', 'query', 'database', 'delegate'] as const).map((type) => <Select.Item key={type} value={type} disabled={type === 'delegate' && !candidates.length}>{staticLabel(type, translate)}</Select.Item>)}</Select.Content></Select.Root></Control>
    {!['custom', 'entries'].includes(value.type) && <p>{translate('This source requires host support before the form can be published. Keep it disabled while configuring.')}</p>}
    {value.type === 'entries' || (value.type === 'custom' && !compact) ? <EntriesEditor prefix={prefix} entries={value.entries ?? []} onChange={(entries) => onChange({ ...value, entries })} />
      : value.type === 'delegate' ? <SettingsSection label={translate('Delegate options')}><Control label={translate('Delegate field')} htmlFor={`${prefix}-delegate-field`}><Select.Root value={value.delegate_field_key ?? ''} onValueChange={(selectedValue) => onChange({ ...value, delegate_field_key: selectedValue })}><Select.Trigger id={`${prefix}-delegate-field`} placeholder={translate('Select an available field')} /><Select.Content>{!candidates.some((field) => field.key === value.delegate_field_key) && <Select.Item value={value.delegate_field_key || '@unavailable'} disabled>{translate('Select an available field')}</Select.Item>}{candidates.map((field) => <Select.Item key={field.key} value={field.key}>{field.general.label}</Select.Item>)}</Select.Content></Select.Root></Control></SettingsSection>
      : value.type === 'query' || value.type === 'database' ? <QuerySourceEditor value={value} onChange={onChange} prefix={prefix} /> : null}
    {((!queryActive && (value.query || value.provider_key)) || (!entriesActive && value.entries?.length)) ? <Box><Button type="button" variant="ghost" aria-expanded={savedSourceOpen} aria-controls={savedSourceId} onClick={() => setSavedSourceOpen((open) => !open)}>{translate('Saved source settings')}</Button><Box id={savedSourceId} hidden={!savedSourceOpen} className="space-y-2">
      {!queryActive && (value.query || value.provider_key) && <QuerySourceEditor value={value} onChange={onChange} prefix={`${prefix}-saved`} />}
      {!entriesActive && !!value.entries?.length && <EntriesEditor prefix={`${prefix}-saved`} entries={value.entries} onChange={(entries) => onChange({ ...value, entries })} />}
    </Box></Box> : null}
  </div>;
}

function EntriesEditor({ entries, onChange, prefix }: { entries: NonNullable<FieldSource['entries']>; onChange: (entries: NonNullable<FieldSource['entries']>) => void; prefix: string }) {
  const translate = useFieldTranslation();
  return <SettingsSection label={translate('Entries')}>
    {entries.map((entry, index) => <div key={index} className="flex min-w-0 flex-wrap items-end gap-2 [&>div]:min-w-0 [&>div:not(:last-child)]:flex-[1_1_12rem]">
      <Control label={translate('Option label')} htmlFor={`${prefix}-label-${index}`}><Input id={`${prefix}-label-${index}`}  maxLength={500} value={entry.label} onChange={(event) => onChange(entries.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))} /></Control>
      <Control label={translate('Option value')} htmlFor={`${prefix}-value-${index}`}><Input id={`${prefix}-value-${index}`}  maxLength={500} value={entry.value} onChange={(event) => onChange(entries.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))} /></Control>
      <div className="flex shrink-0 flex-wrap gap-1">
        <ThemeIconButton type="button"  variant="ghost" aria-label={translate('Move up')} title={translate('Move up')} disabled={index === 0} onClick={() => { const next = [...entries]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; onChange(next); }}><ArrowUp className="size-4" aria-hidden="true" /></ThemeIconButton>
        <ThemeIconButton type="button"  variant="ghost" aria-label={translate('Move down')} title={translate('Move down')} disabled={index === entries.length - 1} onClick={() => { const next = [...entries]; [next[index + 1], next[index]] = [next[index]!, next[index + 1]!]; onChange(next); }}><ArrowDown className="size-4" aria-hidden="true" /></ThemeIconButton>
        <ThemeIconButton type="button"  variant="ghost" aria-label={translate('Remove option')} title={translate('Remove option')}  onClick={() => onChange(entries.filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="size-4" aria-hidden="true" /></ThemeIconButton>
      </div>
    </div>)}
    <Button type="button" variant="outline"  disabled={entries.length >= fieldSchemaLimits.entries} onClick={() => { let suffix = 1; while (entries.some((entry) => entry.value === `option_${suffix}`)) suffix++; onChange([...entries, { value: `option_${suffix}`, label: translate('Option {number}').replace('{number}', String(suffix)) }]); }}>{translate('Add another option')}</Button>
  </SettingsSection>;
}

function DefaultValueEditor({ fieldType, value, onChange, fields, excludeFieldKey }: { fields?: readonly FieldDefinition[]; excludeFieldKey?: string; fieldType: FieldType; value: NonNullable<FieldDefinition['default']>; onChange: (source: NonNullable<FieldDefinition['default']>) => void }) {
  const translate = useFieldTranslation();
  return <div><ValueSourceEditor value={value} fields={fields} excludeFieldKey={excludeFieldKey} compact onChange={(source) => onChange({ ...source, value: source.type === 'custom' ? value.value ?? '' : value.value })} />{value.type === 'custom' && <Control label={translate('Value')} htmlFor="default-source-value"><Input id="default-source-value" type={fieldType === 'month' ? 'month' : 'text'} min={fieldType === 'month' ? fieldSubmissionLimits.monthMinimum : undefined} max={fieldType === 'month' ? fieldSubmissionLimits.monthMaximum : undefined} value={Array.isArray(value.value) ? value.value.join(', ') : String(value.value ?? '')} onChange={(event) => onChange({ ...value, value: fieldType === 'month' ? event.target.value : parseImpactValue(event.target.value) })} /></Control>}</div>;
}

function QuerySourceEditor({ value, onChange, prefix }: { value: FieldSource; onChange: (source: FieldSource) => void; prefix: string }) {
  const translate = useFieldTranslation();
  const query = value.query ?? { resource: '', label_field: 'label', value_field: 'value', limit: 20 };
  const updateQuery = (next: typeof query) => onChange({ ...value, query: next });
  return <div className="space-y-2">
    <SettingsSection label={translate('Query source')}>
      <Button type="button" variant="outline"  onClick={() => onChange({ ...value, provider_key: 'core.content', query: { resource: 'published_posts', label_field: 'title', value_field: 'id', search_field: 'title', limit: 20 } })}>{translate('Use published content')}</Button>
      <p>{translate('Published content supports title search and an optional exact id filter. Results use current public access; unavailable selections must be replaced.')}</p>
      <Control label={translate('Approved provider')} htmlFor={`${prefix}-provider`} hint={translate('Providers are registered by Core or a Plugin; raw database access is never accepted here.')}><Input id={`${prefix}-provider`} maxLength={100} value={value.provider_key ?? ''} onChange={(event) => onChange({ ...value, provider_key: event.target.value || undefined })} /></Control>
      <Control label={translate('Resource')} htmlFor={`${prefix}-resource`}><Input id={`${prefix}-resource`} value={query.resource} maxLength={100} onChange={(event) => updateQuery({ ...query, resource: event.target.value })} /></Control>
    </SettingsSection>
    <SettingsSection label={translate('Match by')}>
      <Control label={translate('Match field')} htmlFor={`${prefix}-search-field`}><Input id={`${prefix}-search-field`} value={query.search_field ?? ''} maxLength={100} onChange={(event) => { const next = { ...query }; if (event.target.value) next.search_field = event.target.value; else delete next.search_field; updateQuery(next); }} /></Control>
      <Control label={translate('Result limit')} htmlFor={`${prefix}-limit`}><Input id={`${prefix}-limit`} type="number" min={1} max={200} value={query.limit ?? 20} onChange={(event) => updateQuery({ ...query, limit: Number(event.target.value) })} /></Control>
    </SettingsSection>
    <SettingsSection label={translate('Additional query filters')}>
      <Button type="button" variant="outline"  disabled={(query.filters?.length ?? 0) >= fieldSchemaLimits.filters} onClick={() => updateQuery({ ...query, filters: [...(query.filters ?? []), { field: query.label_field, operator: 'equals', value: '' }] })}>{translate('Add query filter')}</Button>
      {query.filters?.map((filter, index) => <div key={index} className="flex min-w-0 flex-wrap items-start gap-2 [&>*]:min-w-0 [&>*]:flex-[1_1_8rem]">
        <Input aria-label={translate('Filter field')} maxLength={100} value={filter.field} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, field: event.target.value } : item) })} />
        <Select.Root value={filter.operator} onValueChange={(selectedValue) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, operator: selectedValue as ConditionOperator } : item) })}><Select.Trigger aria-label={translate('Filter operator')} placeholder={translate('Select an available field')} /><Select.Content>{conditionOperators.map((operator) => <Select.Item key={operator} value={operator}>{staticLabel(operator, translate)}</Select.Item>)}</Select.Content></Select.Root>
        {!['is_empty', 'is_not_empty'].includes(filter.operator) && <Input aria-label={translate('Filter value')} value={Array.isArray(filter.value) ? filter.value.join(', ') : String(filter.value ?? '')} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, value: parseFieldSourceFilterValue(item.operator, event.target.value) } : item) })} />}
        <Button type="button" variant="ghost" className="justify-self-start" onClick={() => updateQuery({ ...query, filters: query.filters?.filter((_, itemIndex) => itemIndex !== index) })}>{translate('Remove query filter')}</Button>
      </div>)}
    </SettingsSection>
    <SettingsSection label={translate('Query order')}>
      <Control label={translate('Order by')} htmlFor={`${prefix}-order`}><Input id={`${prefix}-order`} value={query.order?.field ?? ''} maxLength={100} onChange={(event) => { const next = { ...query }; if (event.target.value) next.order = { field: event.target.value, direction: query.order?.direction ?? 'asc' }; else delete next.order; updateQuery(next); }} /></Control>
      {query.order && <Control label={translate('Order direction')} htmlFor={`${prefix}-direction`}><Select.Root value={query.order.direction} onValueChange={(selectedValue) => updateQuery({ ...query, order: { field: query.order!.field, direction: selectedValue as 'asc' | 'desc' } })}><Select.Trigger id={`${prefix}-direction`} placeholder={translate('Select an available field')} /><Select.Content><Select.Item value="asc">{translate('Ascending')}</Select.Item><Select.Item value="desc">{translate('Descending')}</Select.Item></Select.Content></Select.Root></Control>}
    </SettingsSection>
    <SettingsSection label={translate('Field value')}>
      <Control label={translate('Label field')} htmlFor={`${prefix}-label-field`}><Input id={`${prefix}-label-field`} value={query.label_field} maxLength={100} onChange={(event) => updateQuery({ ...query, label_field: event.target.value })} /></Control>
      <Control label={translate('Value field')} htmlFor={`${prefix}-value-field`}><Input id={`${prefix}-value-field`} value={query.value_field} maxLength={100} onChange={(event) => updateQuery({ ...query, value_field: event.target.value })} /></Control>
    </SettingsSection>
  </div>;
}

function SettingsSection({ label, enabled, onEnabledChange, disabled = false, hint, actions, children }: { label?: string; enabled?: boolean; onEnabledChange?: (enabled: boolean) => void; disabled?: boolean; hint?: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  const id = useId();
  return <section aria-label={label} className="min-w-0 space-y-2">
    {(label || actions) && <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      {onEnabledChange ? <Text as="label"><Flex align="center" gap="2"><Checkbox checked={enabled !== false} disabled={disabled} aria-controls={id} aria-expanded={enabled !== false} onCheckedChange={(checked) => onEnabledChange(checked === true)} />{label}</Flex></Text> : label && <h3>{label}</h3>}
      {actions}
    </div>}
    {hint && <p>{hint}</p>}
    <div id={id} hidden={enabled === false} className="min-w-0 space-y-2">{enabled !== false && children}</div>
  </section>;
}

function ImpactValueEditor({ impact, onChange }: { impact: FieldConditionImpact; onChange: (impact: FieldConditionImpact) => void }) {
  const translate = useFieldTranslation();
  const choices = typeof impact.value === 'boolean' ? [{ value: 'true', label: translate('Yes') }, { value: 'false', label: translate('No') }]
    : impact.setting === 'general.width' ? fieldWidths.map((width) => ({ value: String(width), label: `${width}/12` }))
    : impact.setting === 'general.render_type' ? fieldRenderTypes.map((value) => ({ value, label: staticLabel(value, translate) }))
    : impact.setting === 'general.description_placement' ? [{ value: 'before', label: translate('Above field') }, { value: 'after', label: translate('Below field') }]
    : impact.setting === 'general.size' ? [{ value: 'small', label: translate('Small') }, { value: 'medium', label: translate('Medium') }, { value: 'large', label: translate('Large') }]
    : impact.setting === 'general.label_visibility' ? [{ value: 'visible', label: translate('Visible') }, { value: 'hidden', label: translate('Hidden') }]
    : impact.setting === 'input.edit_lock' ? [{ value: 'none', label: translate('No lock') }, { value: 'after_first_save', label: translate('Lock after first save') }, { value: 'timed', label: translate('Timed lock') }] : undefined;
  return choices ? <Select.Root value={String(impact.value)} onValueChange={(selectedValue) => onChange(impactWithValue(impact, selectedValue))}><Select.Trigger aria-label={translate('Setting value')} placeholder={translate('Select an available field')} /><Select.Content>{choices.map((choice) => <Select.Item key={choice.value} value={choice.value}>{choice.label}</Select.Item>)}</Select.Content></Select.Root>
    : <Input aria-label={translate('Setting value')} type={impact.setting === 'input.edit_lock_seconds' ? 'number' : 'text'} min={impact.setting === 'input.edit_lock_seconds' ? 1 : undefined} max={impact.setting === 'input.edit_lock_seconds' ? 31_536_000 : undefined} value={Array.isArray(impact.value) ? impact.value.join(', ') : String(impact.value ?? '')} onChange={(event) => onChange(impactWithValue(impact, event.target.value))} />;
}

function SettingsTabs() {
  const translate = useFieldTranslation();
  return (
    <TabsList aria-label={translate('Field settings')} className="flex-wrap pt-2">
      {tabs.map((item) => <TabsTrigger key={item.key} value={item.key} className="max-w-full shrink-0 whitespace-normal break-words">{staticLabel(item.label, translate)}</TabsTrigger>)}
    </TabsList>
  );
}

function Control({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return <div className="@container/control min-w-0"><div className="grid min-w-0 items-start gap-x-3 gap-y-1 @xs/control:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"><label htmlFor={htmlFor} className="break-words @xs/control:flex @xs/control:items-center">{label}</label><div className="min-w-0">{children}{hint && <p className="mt-1">{hint}</p>}</div></div></div>;
}

function Check({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <Text as="label"><Flex align="center" gap="2"><Checkbox checked={checked} disabled={disabled} onCheckedChange={(next) => onChange(next === true)} />{label}</Flex></Text>;
}

function IconButton({ label, danger = false, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactElement<{ className?: string }> }) {
  return <ThemeIconButton type="button" aria-label={label} title={label} color={danger ? 'red' : undefined} onClick={onClick}>{children}</ThemeIconButton>;
}


function previewLabel(field: FieldDefinition, translate: (message: string) => string): string {
  if (field.field_type === 'select') return translate('Select an option');
  if (field.field_type === 'textarea') return translate('Long text');
  if (field.field_type === 'checkbox') return translate('Choice options');
  if (field.input.read_only) return translate('Read-only value');
  return staticLabel(field.field_type, translate);
}

function staticLabel(value: string, translate: (message: string) => string): string {
  switch (value) {
    case 'Basic information': return translate('Basic information');
    case 'Name': return translate('Name');
    case 'Address': return translate('Address');
    case 'Phone': return translate('Phone');
    case 'Email': return translate('Email');
    case 'Website': return translate('Website');
    case 'Text': return translate('Text');
    case 'Single line': return translate('Single line');
    case 'Paragraph': return translate('Paragraph');
    case 'Password': return translate('Password');
    case 'Numbers': return translate('Numbers');
    case 'Number': return translate('Number');
    case 'Decimal': return translate('Decimal');
    case 'Currency': return translate('Currency');
    case 'Percentage': return translate('Percentage');
    case 'Calculated': return translate('Calculated');
    case 'Choices': return translate('Choices');
    case 'Dropdown': return translate('Dropdown');
    case 'Single choice': return translate('Single choice');
    case 'Multiple choice': return translate('Multiple choice');
    case 'Searchable multiselect': return translate('Searchable multiselect');
    case 'Yes / No': return translate('Yes / No');
    case 'Rating': return translate('Rating');
    case 'Opinion scale': return translate('Opinion scale');
    case 'Consent': return translate('Consent');
    case 'Date and time': return translate('Date and time');
    case 'Date': return translate('Date');
    case 'Date & time': return translate('Date & time');
    case 'Time': return translate('Time');
    case 'Month': return translate('Month');
    case 'Uploads': return translate('Uploads');
    case 'File upload': return translate('File upload');
    case 'Image upload': return translate('Image upload');
    case 'Signature': return translate('Signature');
    case 'Advanced': return translate('Advanced');
    case 'Hidden value': return translate('Hidden value');
    case 'General': return translate('General');
    case 'Display': return translate('Display');
    case 'Input': return translate('Input');
    case 'Populate': return translate('Populate');
    case 'Suggestions': return translate('Suggestions');
    case 'Conditions': return translate('Conditions');
    case 'text': return translate('Text');
    case 'textarea': return translate('Paragraph');
    case 'email': return translate('Email');
    case 'phone': return translate('Phone');
    case 'url': return translate('Website');
    case 'password': return translate('Password');
    case 'number': return translate('Number');
    case 'date': return translate('Date');
    case 'month': return translate('Month');
    case 'datetime': return translate('Date & time');
    case 'select': return translate('Dropdown');
    case 'radio': return translate('Single choice');
    case 'checkbox': return translate('Multiple choice');
    case 'toggle': return translate('Yes / No');
    case 'file': return translate('File upload');
    case 'hidden': return translate('Hidden value');
    case 'text_input': return translate('Single line');
    case 'email_input': return translate('Email');
    case 'phone_input': return translate('Phone');
    case 'url_input': return translate('Website');
    case 'password_input': return translate('Password');
    case 'number_input': return translate('Number');
    case 'date_picker': return translate('Date');
    case 'month_picker': return translate('Month');
    case 'datetime_picker': return translate('Date & time');
    case 'radio_group': return translate('Single choice');
    case 'checkbox_group': return translate('Multiple choice');
    case 'searchable_multiselect': return translate('Searchable multiselect');
    case 'file_upload': return translate('File upload');
    case 'equals': return translate('Equals');
    case 'not_equals': return translate('Does not equal');
    case 'contains': return translate('Contains');
    case 'not_contains': return translate('Does not contain');
    case 'starts_with': return translate('Starts with');
    case 'ends_with': return translate('Ends with');
    case 'greater_than': return translate('Greater than');
    case 'greater_than_or_equal': return translate('Greater than or equal');
    case 'less_than': return translate('Less than');
    case 'less_than_or_equal': return translate('Less than or equal');
    case 'is_empty': return translate('Is empty');
    case 'is_not_empty': return translate('Is not empty');
    case 'in': return translate('In');
    case 'not_in': return translate('Not in');
    case 'general.label': return translate('Field label');
    case 'general.render_type': return translate('Presentation');
    case 'general.description': return translate('Description');
    case 'general.placeholder': return translate('Placeholder');
    case 'general.description_placement': return translate('Description placement');
    case 'general.size': return translate('Field size');
    case 'general.label_visibility': return translate('Label visibility');
    case 'general.width': return translate('Grid width');
    case 'general.break_before': return translate('Start on a new row');
    case 'input.required': return translate('Required');
    case 'input.mask': return translate('Input mask');
    case 'input.read_only': return translate('Read only');
    case 'input.password': return translate('Password input');
    case 'input.edit_lock': return translate('Edit lock');
    case 'input.edit_lock_seconds': return translate('Editable for');
    case 'input.redact': return translate('Redact stored value');
    case 'input.moderation': return translate('Require moderation');
    case 'input.remove_field': return translate('Remove field from forms');
    case 'display.visible': return translate('Visible');
    case 'display.value': return translate('Display value');
    case 'custom': return translate('Custom');
    case 'entries': return translate('Entries');
    case 'query': return translate('Query');
    case 'database': return translate('Database');
    case 'delegate': return translate('Delegate');
    default: return value;
  }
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
  return parseScalarValue(value);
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
  if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(value)) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)
      && (!Number.isInteger(numeric) || Number.isSafeInteger(numeric))
      && compareNumericValues(value, numeric) === 0) return numeric;
  }
  return value;
}
