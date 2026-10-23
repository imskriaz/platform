'use client';

import * as React from 'react';
import { FieldTranslationContext, useFieldTranslation } from './field-translation';
import { AccordionItem, AccordionTrigger, AccordionContent } from './accordion';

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
import {
  Button,
  Input,
} from './primitives';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './dialog';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from './tabs';
import {
  AlignLeft,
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
  return <FieldTranslationContext.Provider value={props.translate ?? inheritedTranslate}><FieldSchemaBuilderContent {...props} /></FieldTranslationContext.Provider>;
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
      <section ref={builderRef} className="w-full min-w-0 bg-[var(--surface)]" aria-label={translate('{label} builder').replace('{label}', schemaLabel)} onPointerDownCapture={() => { suppressDragClick.current = false; if (keyboardMoveRef.current) resetMovement(translate('Move cancelled.')); }} onKeyDownCapture={(event) => { suppressDragClick.current = false; moveWithKeyboard(event); if (event.key === 'Escape') cancelPointerDrag(); }} onBlurCapture={(event) => { if (keyboardMoveRef.current && !event.currentTarget.contains(event.relatedTarget)) resetMovement(translate('Move cancelled.')); }} onClickCapture={(event) => { if (suppressDragClick.current) { suppressDragClick.current = false; event.preventDefault(); event.stopPropagation(); } }}>
        <span id={moveHintId} className="sr-only">{translate('Use arrow keys to choose a position. Press Enter or Space to move, or Escape to cancel.')}</span>
        {/* Pointer announcements must not shift the cards under the finger. */}
        <p role="status" aria-live="polite" aria-atomic="true" className={moveNotice && keyboardMove ? 'border border-[var(--focus)] bg-[var(--surface-2)] p-2 text-xs text-[var(--text-secondary)]' : 'sr-only'}>{moveNotice}</p>
        <div className="grid w-full min-w-0 items-start gap-2">
          <div className="w-full min-w-0">
            {definition.groups.length > 0 && (
            <Tabs value={activePageKey ?? ''} onValueChange={(pageKey) => { setActivePageKey(pageKey); setSelection({ kind: 'group', key: pageKey }); }}>
              {showPageNavigation && <div className="flex min-w-0 items-end border border-[var(--border-strong)] bg-[var(--surface-2)] pl-1 pt-1" aria-label={translate('Page tabs')}>
                <TabsList aria-label={translate('{label} pages').replace('{label}', schemaLabel)} className="min-w-0 flex-1 overflow-x-auto border-0 bg-transparent">
                  {definition.groups.map((group, index) => <TabsTrigger key={group.key} value={group.key} data-page-key={group.key} data-group-drag-handle={group.key} style={{ touchAction: mode === 'definition' ? 'none' : undefined }} aria-describedby={mode === 'definition' ? moveHintId : undefined} onKeyDown={(event) => beginKeyboardMove({ kind: 'group', key: group.key }, event)} onPointerDown={(event) => beginPointerDrag(group.key, event, 'group')} onPointerMove={updatePointerDrag} onPointerUp={finishPointerDrag} onPointerCancel={cancelPointerDrag} onLostPointerCapture={cancelPointerDrag} draggable={mode === 'definition'} onDragStart={(event) => { if (mode !== 'definition') return; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData(FIELD_GROUP_DRAG_TYPE, group.key); beginNativeMove({ kind: 'group', key: group.key }); }} onDragOver={(event) => { if (draggedFieldKey || draggedGroupKey || draggedPaletteField) { event.preventDefault(); if (!draggedGroupKey || !latestDefinition.current.groups.some((page) => page.key === draggedGroupKey)) setActivePageKey(group.key); } }} onDrop={(event) => dropOnPage(group.key, index, event)} onDragEnd={() => setDraggedGroupKey(undefined)} className="min-h-11 shrink-0 sm:min-h-11 border-[var(--border-strong)] px-3 text-[12px] data-[state=active]:border-b-white data-[state=active]:bg-[var(--surface)] data-[state=active]:font-semibold data-[state=active]:text-[var(--link)]">{group.label || translate('Page {number}').replace('{number}', String(group.sort_order + 1))}</TabsTrigger>)}
                  {mode === 'definition' && <button type="button" className="grid min-h-11 min-w-11 shrink-0 place-items-center text-[var(--link)] hover:bg-[var(--surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" aria-label={translate('Add page')} title={translate('Add page')} onClick={createPageElement}><Plus className="h-4 w-4" aria-hidden="true" /></button>}
                </TabsList>
                {activePageKey && <button type="button" className="grid min-h-11 min-w-11 shrink-0 place-items-center border-l border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--link)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" aria-label={translate('Page settings')} title={translate('Page settings')} onClick={() => edit({ kind: 'group', key: activePageKey })}><Settings2 className="h-4 w-4" aria-hidden="true" /></button>}
              </div>}
            {definition.groups.map((group) => (
                  <TabsContent key={group.key} value={group.key} className={`relative w-full border border-[var(--border)] bg-[var(--surface)] p-1 ${showPageNavigation ? 'border-t-0' : ''}`}>
                  <PreviewGroup
                    group={group}
                    structuralEditing={mode === 'definition'}
                    isPage
                    pageAction={!showPageNavigation && activePageKey && group.key === activePageKey && <>
                      {mode === 'definition' && <button type="button" data-group-drag-handle={group.key} aria-label={translate('Move {label}').replace('{label}', group.label)} aria-describedby={moveHintId} style={{ touchAction: 'none' }} className="grid h-11 w-11 shrink-0 self-start place-items-center border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--link)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" onKeyDown={(event) => beginKeyboardMove({ kind: 'group', key: group.key }, event)} onPointerDown={(event) => beginPointerDrag(group.key, event, 'group')} onPointerMove={updatePointerDrag} onPointerUp={finishPointerDrag} onPointerCancel={cancelPointerDrag} onLostPointerCapture={cancelPointerDrag}><GripVertical className="h-4 w-4" aria-hidden="true" /></button>}
                      <button type="button" className="grid h-11 w-11 shrink-0 self-start place-items-center border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] shadow-sm hover:text-[var(--link)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" aria-label={translate('Page settings')} title={translate('Page settings')} onClick={() => edit({ kind: 'group', key: activePageKey })}><Settings2 className="h-4 w-4" aria-hidden="true" /></button>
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
                  />
                </TabsContent>
              ))}
            </Tabs>
            )}
            {definition.groups.length === 0 && (
            <div className="grid min-h-24 place-items-center border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-4 text-center">
              <div>
                <p className="text-sm font-medium">{translate('Start your first page.')}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{translate('Choose a field to create the first page automatically, or start with an empty page.')}</p>
                {mode === 'definition' && <Button type="button" size="sm" variant="outline" className="min-h-11 mt-2 rounded-[2px]" onClick={createPageElement}>{translate('Add empty page')}</Button>}
              </div>
            </div>
            )}
          </div>
        </div>
      </section>

      <Dialog open={mobileLibraryOpen} onOpenChange={setMobileLibraryOpen}>
        <DialogContent className="max-h-[92dvh] max-w-md overflow-hidden p-0">
          <DialogHeader className="border-b border-[var(--border)] px-4 py-3">
            <DialogTitle>{translate('Add field or container')}</DialogTitle>
            <DialogDescription className="sr-only">{translate('Choose one element for the current page.')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="min-h-0 overflow-y-auto p-0">
            <ElementPickerPanel capabilities={capabilities} presentation="dialog" recentFieldKeys={recentFieldKeys} onRecentFieldKey={onRecentFieldKey} favoriteFieldKeys={favoriteFieldKeys} onToggleFavorite={onToggleFavorite} onAddField={createBasicElement} onAddContainer={createContainerElement} onPaletteDragStart={(field) => { dragBaseline.current = latestDefinition.current; setDraggedFieldKey(undefined); setDraggedGroupKey(undefined); setDraggedPaletteField(field); onRecentFieldKey?.(field.key); window.clearTimeout(paletteCloseTimer.current); paletteCloseTimer.current = window.setTimeout(() => { paletteCloseTimer.current = undefined; setMobileLibraryOpen(false); }, 0); }} onPaletteDragEnd={() => setDraggedPaletteField(undefined)} />
          </DialogBody>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(settingsDraft)} onOpenChange={(open) => { if (!open) closeSettings(); }}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-hidden p-0">
          <DialogHeader className="border-b border-[var(--border)] px-4 py-2.5">
            <DialogTitle>{selectedField?.general.label || selectedGroup?.label || translate('Element settings')}</DialogTitle>
            <DialogDescription>{mode === 'override' ? translate('Edit the settings this Network may override.') : selectedField ? translate('Configure this field.') : translate('Configure this layout element.')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="min-h-0 overflow-y-auto p-0">
            {settingsError && <p role="alert" className="border-b border-[var(--danger)] bg-[var(--danger-surface)] p-3 text-sm text-[var(--danger)]">{translate('Check required sources, saved source settings, values, and missing or circular field references.')}</p>}
            {selectedField ? (
              <>
                {mode === 'definition' && (
                  <div className="grid grid-cols-2 gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5">
                    <Control label={translate('Place in')} htmlFor="field-placement">
                      <select id="field-placement" className={controlClass} value={fieldTargetGroupKey} onChange={(event) => { setFieldTargetGroupKey(event.target.value); setPlacementIndex(findGroup(latestDefinition.current, event.target.value)?.fields.filter((field) => field.key !== selectedField.key).length ?? 0); }}>
                        {flattenGroups(definition.groups).map((group) => <option key={group.key} value={group.key}>{definition.groups.some((page) => page.key === group.key) ? translate('Page: {label}').replace('{label}', group.label) : translate('Container: {label}').replace('{label}', group.label)}</option>)}
                      </select>
                    </Control>
                    <Control label={translate('Position')} htmlFor="field-position">
                      <Input className="min-h-11" id="field-position" type="number" min={1} max={(findGroup(definition, fieldTargetGroupKey ?? '')?.fields.filter((field) => field.key !== selectedField.key).length ?? 0) + 1} value={placementIndex + 1} onChange={(event) => setPlacementIndex(Math.max(0, Number(event.target.value) - 1))} />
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
              {mode === 'definition' && <div className="grid grid-cols-2 gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5">
                <Control label={translate('Place in')} htmlFor="group-placement">
                  <select id="group-placement" className={controlClass} value={groupTargetParentKey ?? ''} onChange={(event) => { const parentKey = event.target.value || null; setGroupTargetParentKey(parentKey); const siblings = parentKey ? findGroup(latestDefinition.current, parentKey)?.groups ?? [] : latestDefinition.current.groups; setPlacementIndex(siblings.filter((group) => group.key !== selectedGroup.key).length); }}>
                    {!selectedGroup.repeat && <option value="">{translate('Pages')}</option>}
                    {flattenGroups(definition.groups).filter((group) => group.key !== selectedGroup.key && (group.key === groupParentKey(definition, selectedGroup.key) || moveGroupToParent(definition, selectedGroup.key, group.key, group.groups.length) !== definition)).map((group) => <option key={group.key} value={group.key}>{group.label}</option>)}
                  </select>
                </Control>
                <Control label={translate('Position')} htmlFor="group-position">
                  <Input className="min-h-11" id="group-position" type="number" min={1} max={(groupTargetParentKey ? findGroup(definition, groupTargetParentKey)?.groups ?? [] : definition.groups).filter((group) => group.key !== selectedGroup.key).length + 1} value={placementIndex + 1} onChange={(event) => setPlacementIndex(Math.max(0, Number(event.target.value) - 1))} />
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
          <DialogFooter className="border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5">
            <div className="flex w-full items-center gap-2">
              {selectionRemovable && mode === 'definition' && <IconButton label={translate('Remove element')} danger onClick={removeSelected}><Trash2 /></IconButton>}
              <div className="ml-auto flex items-center gap-2">
                <Button className="min-h-11" type="button" variant="outline" onClick={closeSettings}>{translate('Cancel')}</Button>
                <Button className="min-h-11" type="button" onClick={applySettings}>{translate('Apply')}</Button>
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
    <aside className={presentation === 'sidebar' ? 'h-fit max-h-[calc(100vh-12rem)] overflow-y-auto border border-[var(--border-strong)] bg-[var(--surface-2)] lg:sticky lg:top-4' : 'bg-[var(--surface-2)]'} aria-label={translate('Field library')}>
      <div className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--surface-2)] p-2">
        {presentation === 'sidebar' && <><h3 className="text-[13px] font-semibold">{translate('Add fields')}</h3><p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">{translate('Choose an element for the current page.')}</p></>}
        <label className={`relative block ${presentation === 'sidebar' ? 'mt-2' : ''}`}>
          <span className="sr-only">{translate('Search fields')}</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden="true" />
          <Input type="search" value={search} className="min-h-11 rounded-[2px] bg-[var(--surface)] pl-8 text-[13px]" placeholder={translate('Search fields')} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      <div className="space-y-1 p-2">
        {normalizedSearch === '' && recentFields.length > 0 && <section aria-labelledby="field-library-recent">
          <h4 id="field-library-recent" className="mb-2 text-xs font-semibold">{translate('Recent fields')}</h4>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {recentFields.map(paletteButton)}
          </div>
        </section>}
        {normalizedSearch === '' && (
          <section aria-labelledby="field-library-layout">
            <h4 id="field-library-layout" className="mb-2 text-xs font-semibold">{translate('Layout')}</h4>
            <div className="grid gap-1.5">
              <PaletteButton label={translate('Container')} icon={Grid2X2} onClick={onAddContainer} />
            </div>
          </section>
        )}

        {categories.map((category) => {
          const expanded = normalizedSearch !== '' || expandedCategories.has(category.key);
          return (
            <section key={category.key} className="border-b border-[var(--border)] bg-[var(--surface)]" aria-labelledby={`field-library-${category.key}`}>
              <h4 id={`field-library-${category.key}`}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-2 text-left text-[13px] font-semibold hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]"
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
                  <span className="flex items-center gap-1.5 font-normal text-[var(--text-secondary)]">{category.fields.length}<ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-0' : '-rotate-90'}`} aria-hidden="true" /></span>
                </button>
              </h4>
              {expanded && <div id={`field-library-${category.key}-fields`} className="grid grid-cols-2 gap-1.5 pb-2 sm:grid-cols-3">
                {category.fields.map(paletteButton)}
              </div>}
            </section>
          );
        })}

        {categories.length === 0 && <p className="border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-3 text-center text-xs text-[var(--text-secondary)]">{translate('No fields match “{search}”.').replace('{search}', search.trim())}</p>}
      </div>
    </aside>
  );
}

function PaletteButton({ label, icon: Icon, favorite, favoriteLabel, onToggleFavorite, onClick, onDragStart, onDragEnd }: { label: string; icon: LucideIcon; favorite?: boolean; favoriteLabel?: string; onToggleFavorite?: () => void; onClick: () => void; onDragStart?: (event: React.DragEvent<HTMLButtonElement>) => void; onDragEnd?: () => void }) {
  return (
    <div className="flex min-w-0 border border-[var(--border)] bg-[var(--surface)] transition-colors hover:border-[var(--focus)] hover:bg-[var(--surface-2)]">
      <button type="button" draggable={Boolean(onDragStart)} className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px] font-medium leading-4 text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" title={label} onClick={onClick} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <Icon className="h-4 w-4 shrink-0 text-[var(--link)] group-disabled:text-[var(--text-secondary)]" aria-hidden="true" /><span className="truncate">{label}</span>
      </button>
      {onToggleFavorite && <button type="button" className="grid min-h-11 min-w-11 shrink-0 place-items-center border-l border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--link)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" aria-label={favoriteLabel} title={favoriteLabel} aria-pressed={favorite} onClick={onToggleFavorite}><Star className={`h-3.5 w-3.5 ${favorite ? 'fill-current text-[var(--link)]' : ''}`} aria-hidden="true" /></button>}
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
  const fieldActionControlClass = 'grid min-h-11 min-w-11 place-items-center';
  const groupSelected = selection?.kind === 'group' && selection.key === group.key;
  const activeDrag = Boolean(draggedFieldKey || draggedPaletteField || draggedGroupKey);
  const empty = group.fields.every((field) => field.input.remove_field) && group.groups.length === 0;
  return (
    <section
      data-group-key={group.key}
      className={isPage ? 'bg-[var(--surface)]' : `border bg-[var(--surface)] ${groupSelected ? 'border-[var(--focus)] ring-1 ring-[var(--focus)]' : 'border-[var(--border-strong)]'}`}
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
        <div className="flex border-b border-[var(--border)] bg-[var(--surface-2)]">
        {structuralEditing && <button type="button" data-group-drag-handle={group.key} style={{ touchAction: 'none' }} aria-label={translate('Move {label}').replace('{label}', group.label)} aria-describedby={moveHintId} className="grid min-h-11 min-w-11 place-items-center text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" onKeyDown={(event) => onKeyboardMove({ kind: 'group', key: group.key }, event)} onPointerDown={(event) => onPointerStart(group.key, event, 'group')} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerCancel} onLostPointerCapture={onPointerCancel} draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData(FIELD_GROUP_DRAG_TYPE, group.key); onGroupDragStart(group.key); }} onDragEnd={onGroupDragEnd}><GripVertical className="h-3.5 w-3.5" aria-hidden="true" /></button>}
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 px-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--link)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--focus)]" onClick={() => onEdit({ kind: 'group', key: group.key })}>
          <Grid2X2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="truncate font-semibold">{group.label || translate('Untitled container')}</span>
          {group.repeat && <span className="shrink-0 text-[var(--link)]">{translate('Repeater')}</span>}
          <Settings2 className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>
        </div>
      )}
      {isPage && group.description && <p className="border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-secondary)]">{group.description}</p>}
      <div
        className={`grid ${isPage ? 'p-2' : 'p-1.5'} grid-cols-12 items-start gap-2 border border-dashed ${moveTarget?.parentKey === group.key ? 'border-[var(--focus)] ring-1 ring-[var(--focus)] bg-[var(--surface-2)]' : activeDrag ? 'border-[var(--border-strong)] bg-[var(--surface-2)]' : 'border-transparent'}`}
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
            className={`group relative col-span-12 min-w-0 border bg-[var(--surface)] sm:col-span-[var(--field-span)] ${draggedFieldKey === field.key ? 'opacity-50' : ''} ${selection?.kind === 'field' && selection.key === field.key ? 'border-[var(--focus)] ring-1 ring-[var(--focus)]' : 'border-transparent hover:border-[var(--border-strong)]'}`}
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
            <button type="button" className="flex min-h-11 w-full min-w-0 items-start gap-2 px-2 py-2 text-left hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" aria-label={translate('Settings for {label}').replace('{label}', field.general.label)} onClick={() => onEdit({ kind: 'field', key: field.key })}>
              <span className="block min-w-0 flex-1">
                {field.general.label_visibility === 'visible' && <span className="mb-1 block break-words text-[13px] font-semibold">{field.general.label}{field.input.required && <span className="ml-1 text-[var(--danger)]">*</span>}</span>}
                <FieldPreviewControl field={field} />
                {field.general.description && <span className="mt-1 block text-xs text-[var(--text-secondary)]">{field.general.description}</span>}
              </span>
              <Settings2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
            </button>
            {structuralEditing && <div data-field-actions={field.key} className={`flex-wrap items-center justify-end border-t border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] ${selection?.kind === 'field' && selection.key === field.key ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'}`}>
              <button type="button" data-field-drag-handle={field.key} style={{ touchAction: 'none' }} aria-label={translate('Move {label}').replace('{label}', field.general.label)} aria-describedby={moveHintId} className={`${fieldActionControlClass} cursor-grab focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]`} title={translate('Drag field')} onClick={() => onSelect({ kind: 'field', key: field.key })} onKeyDown={(event) => onKeyboardMove({ kind: 'field', key: field.key }, event)}><GripVertical className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={`${fieldActionControlClass} border-l border-[var(--border)] hover:bg-[var(--surface-2)] hover:text-[var(--link)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--focus)]`} aria-label={translate('Duplicate {label}').replace('{label}', field.general.label)} title={translate('Duplicate')} onClick={() => onDuplicateField(field.key)}><Copy className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className={`${fieldActionControlClass} border-l border-[var(--border)] hover:bg-[var(--danger-surface)] hover:text-[var(--danger)] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[var(--danger)]`} aria-label={translate('Delete {label}').replace('{label}', field.general.label)} title={translate('Delete')} onClick={() => onRemoveField(field.key)}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
              {selection?.kind === 'field' && selection.key === field.key && <FieldResizeHandle field={field} onChange={(width) => onSetFieldWidth(field.key, width)} />}
            </div>}
          </div>
        ))}
        {(structuralEditing || pageAction) && (
          <div className="col-span-12 flex min-w-0 items-start gap-2">
          {structuralEditing && <button
            type="button"
            className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 border border-dashed border-[var(--border)] bg-[var(--surface)] text-[13px] font-medium text-[var(--link)] transition-colors hover:border-[var(--focus)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] ${empty ? 'min-h-24' : 'min-h-11'}`}
            aria-label={translate('Add field to this page')}
            onClick={() => onAddPaletteField(group.key)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> {translate('Add field here')}</button>}
          {pageAction}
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
  return <button type="button" {...props} className="flex min-h-11 min-w-11 shrink-0 cursor-ew-resize items-center justify-center border-l border-[var(--border)] bg-transparent p-0 hover:bg-[var(--surface-2)] hover:text-[var(--link)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)]" aria-orientation="horizontal"><MoveHorizontal className="h-4 w-4" aria-hidden="true" /></button>;
}

function FieldPreviewControl({ field }: { field: FieldDefinition }) {
  const translate = useFieldTranslation();
  const label = field.general.placeholder || previewLabel(field, translate);
  const frame = 'flex min-h-9 items-center border border-[var(--border-strong)] bg-[var(--surface-2)] px-2 py-1.5 text-[13px] font-normal text-[var(--text-secondary)]';

  if (field.field_type === 'month') return <span title={translate('Month')} className={`${frame} justify-between gap-2`}><span>{label}</span><CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" /></span>;
  if (field.general.render_type === 'searchable_multiselect') {
    const options = field.options?.enabled === false || !['custom', 'entries'].includes(field.options?.type ?? '') ? [] : field.options?.entries?.slice(0, 2) ?? [];
    return <span className="grid gap-1.5 text-[12px] font-normal text-[var(--text-secondary)]">
      <span className={`${frame} gap-2`}><Search className="h-3.5 w-3.5" aria-hidden="true" />{translate('Search options')}</span>
      {(options.length ? options.map((option) => option.label) : [translate('Option one'), translate('Option two')]).map((option, index) => <span key={index} className="flex items-center gap-2"><span className="h-3.5 w-3.5 border border-[var(--border-strong)] bg-[var(--surface)]" aria-hidden="true" />{option}</span>)}
    </span>;
  }
  if (field.field_type === 'textarea') return <span className={`${frame} min-h-16 items-start`}>{label}</span>;
  if (field.field_type === 'select') return <span className={`${frame} flex items-center justify-between`}><span>{label}</span><ChevronDown className="h-4 w-4" aria-hidden="true" /></span>;
  if (field.field_type === 'radio') return <span className="grid gap-1.5 py-1 text-[12px] font-normal text-[var(--text-secondary)]"><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)]" />{translate('Option one')}</span><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)]" />{translate('Option two')}</span></span>;
  if (field.field_type === 'checkbox') return <span className="grid gap-1.5 py-1 text-[12px] font-normal text-[var(--text-secondary)]"><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 border border-[var(--border-strong)] bg-[var(--surface)]" />{translate('Option one')}</span><span className="flex items-center gap-2"><span className="h-3.5 w-3.5 border border-[var(--border-strong)] bg-[var(--surface)]" />{translate('Option two')}</span></span>;
  if (field.field_type === 'toggle') return <span className="flex min-h-9 items-center gap-2 text-[12px] font-normal text-[var(--text-secondary)]"><span className="relative h-5 w-9 rounded-full bg-[var(--border-strong)]"><span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[var(--surface)] shadow-sm" /></span>{translate('No')}</span>;
  if (field.field_type === 'file') return <span className="flex min-h-14 items-center justify-center gap-2 border border-dashed border-[var(--border-strong)] bg-[var(--surface-2)] px-2 py-2 text-[12px] font-normal text-[var(--text-secondary)]"><FileUp className="h-4 w-4" aria-hidden="true" />{translate('Choose a file')}</span>;
  if (field.field_type === 'hidden') return <span className="inline-flex min-h-8 items-center gap-1.5 border border-dashed border-[var(--border-strong)] bg-[var(--surface-2)] px-2 text-[12px] font-normal text-[var(--text-secondary)]"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />{translate('Not shown to respondents')}</span>;
  return <span className={`${frame} break-words`}>{label}</span>;
}

function GroupInspector({ group, identityLocked, isPage, onChange }: { group: FieldGroupDefinition; identityLocked: boolean; isPage: boolean; onChange: (group: FieldGroupDefinition) => void }) {
  const translate = useFieldTranslation();
  const columnLayout = directFieldColumnLayout(group);
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-2">
        <Control label={isPage ? translate('Page label') : translate('Container label')} htmlFor="group-label" hint={identityLocked ? translate('The inherited layout identity remains unchanged.') : undefined}><Input className="min-h-11" id="group-label" value={group.label} maxLength={160} onChange={(event) => onChange({ ...group, label: event.target.value, step: group.step ? { ...group.step, label: event.target.value } : group.step })} /></Control>
        <Control label={translate('Field columns')} htmlFor="group-columns" hint={translate('Sets the grid width of fields directly inside this page or container.')}>
          <select id="group-columns" className={controlClass} value={columnLayout} onChange={(event) => onChange(groupWithColumnLayout(group, Number(event.target.value) as 1 | 2 | 3))}>
            {columnLayout === 'custom' && <option value="custom" disabled>{translate('Custom widths')}</option>}
            <option value="1">{translate('1 column')}</option>
            <option value="2">{translate('2 columns')}</option>
            <option value="3">{translate('3 columns')}</option>
          </select>
        </Control>
        <div className="sm:col-span-2"><Control label={translate('Description')} htmlFor="group-description"><textarea id="group-description" className={controlClass} rows={2} maxLength={1000} value={group.description} onChange={(event) => onChange({ ...group, description: event.target.value })} /></Control></div>
        <p className="text-xs text-[var(--text-secondary)] sm:col-span-2">{isPage ? translate('Pages define navigation steps and cannot repeat.') : translate('Containers group related fields and may repeat as one unit.')}</p>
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
      <TabsContent value={tab} className="space-y-2 p-3">
        {tab === 'general' && <GeneralSettings field={field} identityLocked={identityLocked} onChange={onChange} />}
        {tab === 'display' && <DisplaySettings field={field} onChange={onChange} />}
        {tab === 'input' && <InputSettings field={field} onChange={onChange} />}
        {tab === 'populate' && <PopulateSettings field={field} fields={allFields} onChange={onChange} />}
        {tab === 'suggestions' && <SuggestionSettings field={field} fields={allFields} onChange={onChange} />}
        {tab === 'conditions' && <ConditionSettings field={field} fields={allFields} onChange={onChange} />}
      </TabsContent>
      </Tabs>
    </div>
  );
}

function GeneralSettings({ field, identityLocked, onChange }: { field: FieldDefinition; identityLocked: boolean; onChange: (field: FieldDefinition) => void }) {
  const translate = useFieldTranslation();
  return <SettingsSection>
    <Control label={translate('Field label')} htmlFor="field-label"><Input className="min-h-11" id="field-label" value={field.general.label} maxLength={160} onChange={(event) => onChange({ ...field, general: { ...field.general, label: event.target.value } })} /></Control>
    <Control label={translate('Field type')} htmlFor="field-type" hint={identityLocked ? translate('Defined by the base schema so stored values remain compatible.') : undefined}>
      <select id="field-type" className={controlClass} disabled={identityLocked} value={field.field_type} onChange={(event) => onChange(fieldWithType(field, event.target.value as FieldDefinition['field_type']))}>
        {fieldTypes.map((type) => <option key={type} value={type}>{staticLabel(type, translate)}</option>)}
      </select>
    </Control>
    <Control label={translate('Presentation')} htmlFor="render-type"><select id="render-type" className={controlClass} value={field.general.render_type} onChange={(event) => onChange({ ...field, general: { ...field.general, render_type: event.target.value as FieldDefinition['general']['render_type'] } })}>{renderTypesForFieldType(field.field_type).map((renderType) => <option key={renderType} value={renderType}>{staticLabel(renderType, translate)}</option>)}</select></Control>

    <div className="sm:col-span-2"><RepeatSettings label={translate('Repeat this field')} disabled={identityLocked} repeat={field.repeat} onChange={(repeat) => onChange({ ...field, repeat })} /></div>
    <div className="sm:col-span-2"><Control label={translate('Description')} htmlFor="field-description"><textarea id="field-description" className={controlClass} rows={2} value={field.general.description} maxLength={1000} onChange={(event) => onChange({ ...field, general: { ...field.general, description: event.target.value } })} /></Control></div>
  </SettingsSection>;
}

function RepeatSettings({ label, onChange, repeat, disabled = false }: { disabled?: boolean; label: string; repeat: FieldDefinition['repeat']; onChange: (repeat: FieldDefinition['repeat']) => void }) {
  const translate = useFieldTranslation();
  const enabled = repeat !== undefined;
  const value = repeat ?? { minimum_items: 1, initial_items: 1, maximum_items: 10 };
  return (
    <fieldset disabled={disabled} className="border-t border-[var(--border)] pt-4">
      <legend className="sr-only">{translate('Repeater')}</legend>
      <Check label={label} checked={enabled} onChange={(checked) => onChange(checked ? value : undefined)} />
      {enabled && (
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Control label={translate('Minimum')} htmlFor="repeat-minimum"><Input className="min-h-11" id="repeat-minimum" type="number" min={0} max={100} value={value.minimum_items} onChange={(event) => { const minimum = boundedInteger(event.target.value); onChange({ minimum_items: minimum, initial_items: Math.max(minimum, value.initial_items), maximum_items: Math.max(minimum, value.maximum_items) }); }} /></Control>
          <Control label={translate('Initially shown')} htmlFor="repeat-initial"><Input className="min-h-11" id="repeat-initial" type="number" min={value.minimum_items} max={value.maximum_items} value={value.initial_items} onChange={(event) => onChange({ ...value, initial_items: Math.max(value.minimum_items, Math.min(value.maximum_items, boundedInteger(event.target.value))) })} /></Control>
          <Control label={translate('Maximum')} htmlFor="repeat-maximum"><Input className="min-h-11" id="repeat-maximum" type="number" min={value.initial_items} max={100} value={value.maximum_items} onChange={(event) => onChange({ ...value, maximum_items: Math.max(value.initial_items, boundedInteger(event.target.value)) })} /></Control>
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
    {supportsPlaceholder && <Control label={translate('Placeholder')} htmlFor="field-placeholder"><Input className="min-h-11" id="field-placeholder" value={field.general.placeholder} maxLength={300} onChange={(event) => onChange({ ...field, general: { ...field.general, placeholder: event.target.value } })} /></Control>}
    <Control label={translate('Description placement')} htmlFor="description-placement"><select id="description-placement" className={controlClass} value={field.general.description_placement} onChange={(event) => onChange({ ...field, general: { ...field.general, description_placement: event.target.value as 'before' | 'after' } })}><option value="after">{translate('Below field')}</option><option value="before">{translate('Above field')}</option></select></Control>
    <Control label={translate('Field size')} htmlFor="field-size"><select id="field-size" className={controlClass} value={field.general.size} onChange={(event) => onChange({ ...field, general: { ...field.general, size: event.target.value as 'small' | 'medium' | 'large' } })}><option value="small">{translate('Small')}</option><option value="medium">{translate('Medium')}</option><option value="large">{translate('Large')}</option></select></Control>
    <Control label={translate('Grid width')} htmlFor="field-width"><select id="field-width" className={controlClass} value={field.general.width} onChange={(event) => onChange({ ...field, general: { ...field.general, width: Number(event.target.value) as FieldDefinition['general']['width'] } })}>{[3, 4, 6, 8, 9, 12].map((width) => <option key={width} value={width}>{width}/12</option>)}</select></Control>
    </SettingsSection>
    <SettingsSection><Check label={translate('Hide field label')} checked={field.general.label_visibility === 'hidden'} onChange={(checked) => onChange({ ...field, general: { ...field.general, label_visibility: checked ? 'hidden' : 'visible' } })} /></SettingsSection>
    <SettingsSection><Check label={translate('Start on a new row')} checked={field.general.break_before} onChange={(checked) => onChange({ ...field, general: { ...field.general, break_before: checked } })} /></SettingsSection>
    <fieldset className="border border-[var(--border)] bg-[var(--surface-2)] p-3">
      <legend className="mb-2 text-[13px] font-semibold">{translate('Audience visibility')}</legend>
      <p className="text-xs text-[var(--text-secondary)]">{translate('Role, Member Type, and User Membership rules use the shared condition processor at render and access boundaries.')}</p>
      <Button ref={addAudienceRuleRef} type="button" size="sm" variant="outline" className="min-h-11 mt-3 rounded-[2px]" onClick={() => onChange({ ...field, visibility: [...field.visibility, { audience: 'role', values: [], access: 'editable' }] })}>{translate('Add audience rule')}</Button>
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
    <fieldset className="mt-3 border border-[var(--border)] bg-[var(--surface-2)] p-3">
      <legend className="px-1 text-xs font-semibold text-[var(--text-secondary)]">{translate('Audience rule {number}').replace('{number}', String(ruleNumber))}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor={audienceId}>
          {translate('Audience')}<select
            id={audienceId}
            aria-label={translate('Audience for rule {number}').replace('{number}', String(ruleNumber))}
            className={audienceControlClass}
            value={rule.audience}
            onChange={(event) => onAudienceChange(event.target.value as FieldVisibilityRule['audience'])}
          >
            <option value="role">{translate('Role')}</option>
            <option value="member_type">{translate('Member Type')}</option>
            <option value="user_membership">{translate('User Membership')}</option>
          </select>
        </label>
        <label className="block text-xs font-medium text-[var(--text-secondary)]" htmlFor={accessId}>
          {translate('Access')}<select
            id={accessId}
            aria-label={translate('Access for rule {number}').replace('{number}', String(ruleNumber))}
            className={audienceControlClass}
            value={rule.access}
            onChange={(event) => onAccessChange(event.target.value as FieldVisibilityRule['access'])}
          >
            <option value="editable">{translate('Editable')}</option>
            <option value="read_only">{translate('Read only')}</option>
            <option value="redacted">{translate('Redacted')}</option>
            <option value="hidden">{translate('Hidden')}</option>
          </select>
        </label>
        <label className="block text-xs font-medium text-[var(--text-secondary)] sm:col-span-2" htmlFor={valuesId}>
          {translate('Values')}<Input
             id={valuesId}
             aria-label={translate('Values for rule {number}').replace('{number}', String(ruleNumber))}
             aria-describedby={valuesHintId}
             className="min-h-11 mt-1 rounded-[2px]"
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
            {translate('Separate multiple values with commas.')}</span>
        </label>
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="min-h-11 mt-2 rounded-[2px] px-2 text-[var(--danger)] hover:bg-[var(--danger-surface)] hover:text-red-800"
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
    {supportsMask && <SettingsSection><Control label={translate('Input mask')} htmlFor="input-mask"><Input className="min-h-11" id="input-mask" value={field.input.mask} maxLength={160} onChange={(event) => setInput('mask', event.target.value)} /></Control></SettingsSection>}
    <SettingsSection><Check label={translate('Read only')} checked={field.input.read_only} onChange={(value) => setInput('read_only', value)} /></SettingsSection>
    {supportsMask && <SettingsSection hint={translate('Password storage is unavailable for this form.')}><Check label={translate('Password entry')} checked={field.input.password} disabled={!field.input.password} onChange={(value) => setInput('password', value)} /></SettingsSection>}
    <SettingsSection>
      <Control label={translate('Edit lock')} htmlFor="edit-lock"><select id="edit-lock" className={controlClass} value={field.input.edit_lock} onChange={(event) => { const input = { ...field.input, edit_lock: event.target.value as FieldDefinition['input']['edit_lock'] }; if (input.edit_lock === 'timed') input.edit_lock_seconds = input.edit_lock_seconds ?? 3600; else delete input.edit_lock_seconds; onChange({ ...field, input }); }}><option value="none">{translate('No lock')}</option><option value="after_first_save">{translate('Lock after first save')}</option><option value="timed">{translate('Timed lock')}</option></select></Control>
      {field.input.edit_lock === 'timed' && <SettingsSection><Control label={translate('Editable for')} htmlFor="edit-lock-seconds" hint={translate('Seconds after the first saved value.')}><Input className="min-h-11" id="edit-lock-seconds" type="number" min={1} max={31_536_000} value={field.input.edit_lock_seconds ?? 3600} onChange={(event) => setInput('edit_lock_seconds', Number(event.target.value))} /></Control></SettingsSection>}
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
  if (['toggle', 'file', 'hidden', 'password'].includes(field.field_type)) return <p className="text-sm text-[var(--text-secondary)]">{translate('Suggestions do not apply to this field type.')}</p>;
  const suggestions = field.suggestions ?? { enabled: false, mode: 'suggest' as const, source: { type: 'entries' as const, entries: [] }, mappings: [] };
  const targets = fields.filter((candidate) => candidate.key !== field.key);
  return <SettingsSection label={translate('Enable suggestions')} hint={translate('Suggestions require a host with a suggestion provider. Keep configuration disabled until one is available.')} enabled={suggestions.enabled} onEnabledChange={(enabled) => onChange({ ...field, suggestions: { ...suggestions, enabled } })}>
    <Control label={translate('Behavior')} htmlFor="suggestion-mode"><select id="suggestion-mode" className={controlClass} value={suggestions.mode} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mode: event.target.value as 'suggest' | 'auto_fill' } })}><option value="suggest">{translate('Suggest values')}</option><option value="auto_fill">{translate('Auto-fill mapped fields')}</option></select></Control>
    <ValueSourceEditor prefix="suggestion-source" value={suggestions.source} fields={fields} excludeFieldKey={field.key} onChange={(source) => onChange({ ...field, suggestions: { ...suggestions, source } })} />
    {suggestions.mode === 'auto_fill' && <SettingsSection label={translate('Field mappings')} hint={translate('Disabled mappings are kept and do not fill values.')}>
      {suggestions.mappings.map((mapping, index) => <SettingsSection key={index} label={translate('Mapping {number}').replace('{number}', String(index + 1))} enabled={mapping.enabled !== false} onEnabledChange={(enabled) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, enabled } : item) } })}>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <Control label={translate('Provider field')} htmlFor={`mapping-source-${index}`}><Input id={`mapping-source-${index}`} className="min-h-11" maxLength={100} value={mapping.source_field} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, source_field: event.target.value } : item) } })} /></Control>
          <Control label={translate('Target field')} htmlFor={`mapping-target-${index}`}><select id={`mapping-target-${index}`} className={controlClass} value={mapping.target_field_key} onChange={(event) => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.map((item, itemIndex) => itemIndex === index ? { ...item, target_field_key: event.target.value } : item) } })}>{!targets.some((item) => item.key === mapping.target_field_key) && <option value={mapping.target_field_key} disabled>{translate('Select an available field')}</option>}{targets.map((item) => <option key={item.key} value={item.key}>{item.general.label}</option>)}</select></Control>
        </div>
        <Button type="button" size="sm" variant="ghost" className="min-h-11 text-[var(--danger)]" onClick={() => onChange({ ...field, suggestions: { ...suggestions, mappings: suggestions.mappings.filter((_, itemIndex) => itemIndex !== index) } })}>{translate('Remove mapping')}</Button>
      </SettingsSection>)}
      <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={!targets.length || suggestions.mappings.length >= fieldSchemaLimits.mappings} onClick={() => { const target = targets[0]; if (target) onChange({ ...field, suggestions: { ...suggestions, mappings: [...suggestions.mappings, { source_field: 'value', target_field_key: target.key }] } }); }}>{translate('+ Add mapping')}</Button>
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
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{translate('Conditional actions')}</h3><Button type="button" size="sm" variant="outline" className="min-h-11" disabled={!candidates.length || field.conditions.length >= fieldSchemaLimits.conditions} onClick={addCondition}>{translate('Add condition')}</Button></div>
    {field.conditions.map((condition, index) => <ConditionEditor key={condition.key} condition={condition} number={index + 1} fields={candidates} onChange={(next) => onChange({ ...field, conditions: field.conditions.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={() => onChange({ ...field, conditions: field.conditions.filter((_, itemIndex) => itemIndex !== index) })} />)}
  </SettingsSection>;
}

function ConditionEditor({ condition, number, fields, onChange, onRemove }: { number: number; condition: FieldCondition; fields: readonly FieldDefinition[]; onChange: (condition: FieldCondition) => void; onRemove: () => void }) {
  const translate = useFieldTranslation();
  return <SettingsSection label={translate('Condition {number}').replace('{number}', String(number))} enabled={condition.enabled !== false} onEnabledChange={(enabled) => onChange({ ...condition, enabled })} actions={<Button type="button" size="sm" variant="ghost" className="min-h-11 text-[var(--danger)]" onClick={onRemove}>{translate('Remove')}</Button>}>
    <div className="flex flex-wrap items-center gap-2"><select aria-label={translate('Rule matching')} className={`${controlClass} w-auto`} value={condition.match} onChange={(event) => onChange({ ...condition, match: event.target.value as 'all' | 'any' })}><option value="all">{translate('Match all rules')}</option><option value="any">{translate('Match any rule')}</option></select></div>
    <div className="space-y-2">{condition.impacts.map((impact, index) => <ImpactEditor key={`${condition.key}-impact-${index}`} impact={impact} onChange={(next) => onChange({ ...condition, impacts: condition.impacts.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={condition.impacts.length > 1 ? () => onChange({ ...condition, impacts: condition.impacts.filter((_, itemIndex) => itemIndex !== index) }) : undefined} />)}</div>
    <button type="button" className="mt-2 min-h-11 text-xs text-[var(--link)]" disabled={condition.impacts.length >= fieldSchemaLimits.impacts} onClick={() => onChange({ ...condition, impacts: [...condition.impacts, { setting: 'display.visible', value: true }] })}>{translate('+ Add action')}</button>
    <div className="space-y-2">{condition.rules.map((rule, index) => <RuleEditor key={`${condition.key}-rule-${index}`} rule={rule} fields={fields} onChange={(next) => onChange({ ...condition, rules: condition.rules.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={condition.rules.length > 1 ? () => onChange({ ...condition, rules: condition.rules.filter((_, itemIndex) => itemIndex !== index) }) : undefined} />)}</div>
    <button type="button" className="mt-2 min-h-11 text-xs text-[var(--link)]" disabled={!fields.length || condition.rules.length >= fieldSchemaLimits.rules} onClick={() => onChange({ ...condition, rules: [...condition.rules, { field_key: fields[0]!.key, operator: 'equals', value: '' }] })}>{translate('+ Add rule')}</button>
    <div className="my-3 border-t border-[var(--border)]" />

  </SettingsSection>;
}

function RuleEditor({ rule, fields, onChange, onRemove }: { rule: FieldCondition['rules'][number]; fields: readonly FieldDefinition[]; onChange: (rule: FieldCondition['rules'][number]) => void; onRemove?: () => void }) {
  const translate = useFieldTranslation();
  return <div className="grid min-w-0 gap-2 border border-[var(--border)] bg-[var(--surface)] p-2 sm:grid-cols-3"><select aria-label={translate('Source field')} className={controlClass} value={rule.field_key} onChange={(event) => onChange({ ...rule, field_key: event.target.value })}>{fields.map((item) => <option key={item.key} value={item.key}>{item.general.label}</option>)}</select><select aria-label={translate('Operator')} className={controlClass} value={rule.operator} onChange={(event) => onChange({ ...rule, operator: event.target.value as ConditionOperator, ...(['is_empty', 'is_not_empty'].includes(event.target.value) ? { value: undefined } : { value: rule.value ?? '' }) })}>{conditionOperators.map((operator) => <option key={operator} value={operator}>{staticLabel(operator, translate)}</option>)}</select>{!['is_empty', 'is_not_empty'].includes(rule.operator) && <Input className="min-h-11" aria-label={translate('Matching value')} value={Array.isArray(rule.value) ? rule.value.join(', ') : String(rule.value ?? '')} onChange={(event) => onChange({ ...rule, value: parseConditionValue(rule.operator, event.target.value) })} />}{onRemove && <button type="button" className="min-h-11 justify-self-start text-xs text-[var(--danger)]" onClick={onRemove}>{translate('Remove rule')}</button>}</div>;
}

function ImpactEditor({ impact, onChange, onRemove }: { impact: FieldCondition['impacts'][number]; onChange: (impact: FieldCondition['impacts'][number]) => void; onRemove?: () => void }) {
  const translate = useFieldTranslation();
  return <div className="grid min-w-0 gap-2 border border-[var(--border)] bg-[var(--surface)] p-2 sm:grid-cols-2"><select aria-label={translate('Setting to change')} className={controlClass} value={impact.setting} onChange={(event) => onChange(defaultImpact(event.target.value as FieldSettingPath))}>{fieldSettingPaths.map((setting) => <option key={setting} value={setting}>{staticLabel(setting, translate)}</option>)}</select><ImpactValueEditor impact={impact} onChange={onChange} />{onRemove && <button type="button" className="min-h-11 justify-self-start text-xs text-[var(--danger)]" onClick={onRemove}>{translate('Remove action')}</button>}</div>;
}

function ValueSourceEditor({ value, onChange, compact = false, fields = [], excludeFieldKey, prefix = compact ? 'default-source' : 'value-source' }: { value: FieldSource; onChange: (source: FieldSource) => void; compact?: boolean; fields?: readonly FieldDefinition[]; excludeFieldKey?: string; prefix?: string }) {
  const translate = useFieldTranslation();
  const candidates = fields.filter((field) => field.key !== excludeFieldKey);
  const queryActive = value.type === 'query' || value.type === 'database';
  const entriesActive = value.type === 'entries' || (value.type === 'custom' && !compact);
  return <div className="space-y-3">
    <Control label={translate('Source')} htmlFor={`${prefix}-type`}><select id={`${prefix}-type`} className={controlClass} value={value.type} onChange={(event) => { const type = event.target.value as FieldSourceKind; onChange({ ...value, type, ...((type === 'custom' || type === 'entries') && !value.entries && !compact ? { entries: [] } : {}), ...(type === 'delegate' && !value.delegate_field_key && candidates[0] ? { delegate_field_key: candidates[0].key } : {}), ...((type === 'query' || type === 'database') && !value.query ? { query: { resource: 'posts', label_field: 'label', value_field: 'value', limit: 20 } } : {}) }); }}>{(['custom', 'entries', 'query', 'database', 'delegate'] as const).map((type) => <option key={type} value={type} disabled={type === 'delegate' && !candidates.length}>{staticLabel(type, translate)}</option>)}</select></Control>
    {!['custom', 'entries'].includes(value.type) && <p className="text-xs text-[var(--text-secondary)]">{translate('This source requires host support before the form can be published. Keep it disabled while configuring.')}</p>}
    {value.type === 'entries' || (value.type === 'custom' && !compact) ? <EntriesEditor prefix={prefix} entries={value.entries ?? []} onChange={(entries) => onChange({ ...value, entries })} />
      : value.type === 'delegate' ? <SettingsSection label={translate('Delegate options')}><Control label={translate('Delegate field')} htmlFor={`${prefix}-delegate-field`}><select id={`${prefix}-delegate-field`} className={controlClass} value={value.delegate_field_key ?? ''} onChange={(event) => onChange({ ...value, delegate_field_key: event.target.value })}>{!candidates.some((field) => field.key === value.delegate_field_key) && <option value={value.delegate_field_key ?? ''} disabled>{translate('Select an available field')}</option>}{candidates.map((field) => <option key={field.key} value={field.key}>{field.general.label}</option>)}</select></Control></SettingsSection>
      : value.type === 'query' || value.type === 'database' ? <QuerySourceEditor value={value} onChange={onChange} prefix={prefix} /> : null}
    {((!queryActive && (value.query || value.provider_key)) || (!entriesActive && value.entries?.length)) ? <AccordionItem className="min-w-0"><AccordionTrigger>{translate('Saved source settings')}</AccordionTrigger><AccordionContent className="space-y-2 p-2">
      {!queryActive && (value.query || value.provider_key) && <QuerySourceEditor value={value} onChange={onChange} prefix={`${prefix}-saved`} />}
      {!entriesActive && !!value.entries?.length && <EntriesEditor prefix={`${prefix}-saved`} entries={value.entries} onChange={(entries) => onChange({ ...value, entries })} />}
    </AccordionContent></AccordionItem> : null}
  </div>;
}

function EntriesEditor({ entries, onChange, prefix }: { entries: NonNullable<FieldSource['entries']>; onChange: (entries: NonNullable<FieldSource['entries']>) => void; prefix: string }) {
  const translate = useFieldTranslation();
  return <SettingsSection label={translate('Entries')}>
    {entries.map((entry, index) => <div key={index} className="space-y-2 border border-[var(--border)] bg-[var(--surface)] p-2">
      <Control label={translate('Option label')} htmlFor={`${prefix}-label-${index}`}><Input id={`${prefix}-label-${index}`} className="min-h-11" maxLength={500} value={entry.label} onChange={(event) => onChange(entries.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item))} /></Control>
      <Control label={translate('Option value')} htmlFor={`${prefix}-value-${index}`}><Input id={`${prefix}-value-${index}`} className="min-h-11" maxLength={500} value={entry.value} onChange={(event) => onChange(entries.map((item, itemIndex) => itemIndex === index ? { ...item, value: event.target.value } : item))} /></Control>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={index === 0} onClick={() => { const next = [...entries]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; onChange(next); }}>{translate('Move up')}</Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={index === entries.length - 1} onClick={() => { const next = [...entries]; [next[index + 1], next[index]] = [next[index]!, next[index + 1]!]; onChange(next); }}>{translate('Move down')}</Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-11 text-[var(--danger)]" onClick={() => onChange(entries.filter((_, itemIndex) => itemIndex !== index))}>{translate('Remove option')}</Button>
      </div>
    </div>)}
    <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={entries.length >= fieldSchemaLimits.entries} onClick={() => { let suffix = 1; while (entries.some((entry) => entry.value === `option_${suffix}`)) suffix++; onChange([...entries, { value: `option_${suffix}`, label: translate('Option {number}').replace('{number}', String(suffix)) }]); }}>{translate('Add another option')}</Button>
  </SettingsSection>;
}

function DefaultValueEditor({ fieldType, value, onChange, fields, excludeFieldKey }: { fields?: readonly FieldDefinition[]; excludeFieldKey?: string; fieldType: FieldType; value: NonNullable<FieldDefinition['default']>; onChange: (source: NonNullable<FieldDefinition['default']>) => void }) {
  const translate = useFieldTranslation();
  return <div><ValueSourceEditor value={value} fields={fields} excludeFieldKey={excludeFieldKey} compact onChange={(source) => onChange({ ...source, value: source.type === 'custom' ? value.value ?? '' : value.value })} />{value.type === 'custom' && <Control label={translate('Value')} htmlFor="default-source-value"><Input className="min-h-11" id="default-source-value" type={fieldType === 'month' ? 'month' : 'text'} min={fieldType === 'month' ? fieldSubmissionLimits.monthMinimum : undefined} max={fieldType === 'month' ? fieldSubmissionLimits.monthMaximum : undefined} value={Array.isArray(value.value) ? value.value.join(', ') : String(value.value ?? '')} onChange={(event) => onChange({ ...value, value: fieldType === 'month' ? event.target.value : parseImpactValue(event.target.value) })} /></Control>}</div>;
}

function QuerySourceEditor({ value, onChange, prefix }: { value: FieldSource; onChange: (source: FieldSource) => void; prefix: string }) {
  const translate = useFieldTranslation();
  const query = value.query ?? { resource: '', label_field: 'label', value_field: 'value', limit: 20 };
  const updateQuery = (next: typeof query) => onChange({ ...value, query: next });
  return <div className="space-y-2">
    <SettingsSection label={translate('Query source')}>
      <Control label={translate('Approved provider')} htmlFor={`${prefix}-provider`} hint={translate('Providers are registered by Core or a Plugin; raw database access is never accepted here.')}><Input className="min-h-11" id={`${prefix}-provider`} maxLength={100} value={value.provider_key ?? ''} onChange={(event) => onChange({ ...value, provider_key: event.target.value || undefined })} /></Control>
      <Control label={translate('Resource')} htmlFor={`${prefix}-resource`}><Input className="min-h-11" id={`${prefix}-resource`} value={query.resource} maxLength={100} onChange={(event) => updateQuery({ ...query, resource: event.target.value })} /></Control>
    </SettingsSection>
    <SettingsSection label={translate('Match by')}>
      <Control label={translate('Match field')} htmlFor={`${prefix}-search-field`}><Input className="min-h-11" id={`${prefix}-search-field`} value={query.search_field ?? ''} maxLength={100} onChange={(event) => { const next = { ...query }; if (event.target.value) next.search_field = event.target.value; else delete next.search_field; updateQuery(next); }} /></Control>
      <Control label={translate('Result limit')} htmlFor={`${prefix}-limit`}><Input className="min-h-11" id={`${prefix}-limit`} type="number" min={1} max={200} value={query.limit ?? 20} onChange={(event) => updateQuery({ ...query, limit: Number(event.target.value) })} /></Control>
    </SettingsSection>
    <SettingsSection label={translate('Additional query filters')}>
      <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={(query.filters?.length ?? 0) >= fieldSchemaLimits.filters} onClick={() => updateQuery({ ...query, filters: [...(query.filters ?? []), { field: query.label_field, operator: 'equals', value: '' }] })}>{translate('Add query filter')}</Button>
      {query.filters?.map((filter, index) => <div key={index} className="grid min-w-0 gap-2 border border-[var(--border)] bg-[var(--surface)] p-2 sm:grid-cols-3">
        <Input className="min-h-11" aria-label={translate('Filter field')} maxLength={100} value={filter.field} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, field: event.target.value } : item) })} />
        <select aria-label={translate('Filter operator')} className={controlClass} value={filter.operator} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, operator: event.target.value as ConditionOperator } : item) })}>{conditionOperators.map((operator) => <option key={operator} value={operator}>{staticLabel(operator, translate)}</option>)}</select>
        {!['is_empty', 'is_not_empty'].includes(filter.operator) && <Input className="min-h-11" aria-label={translate('Filter value')} value={Array.isArray(filter.value) ? filter.value.join(', ') : String(filter.value ?? '')} onChange={(event) => updateQuery({ ...query, filters: query.filters?.map((item, itemIndex) => itemIndex === index ? { ...item, value: parseConditionValue(item.operator, event.target.value) } : item) })} />}
        <Button type="button" size="sm" variant="ghost" className="min-h-11 justify-self-start text-[var(--danger)]" onClick={() => updateQuery({ ...query, filters: query.filters?.filter((_, itemIndex) => itemIndex !== index) })}>{translate('Remove query filter')}</Button>
      </div>)}
    </SettingsSection>
    <SettingsSection label={translate('Query order')}>
      <Control label={translate('Order by')} htmlFor={`${prefix}-order`}><Input className="min-h-11" id={`${prefix}-order`} value={query.order?.field ?? ''} maxLength={100} onChange={(event) => { const next = { ...query }; if (event.target.value) next.order = { field: event.target.value, direction: query.order?.direction ?? 'asc' }; else delete next.order; updateQuery(next); }} /></Control>
      {query.order && <Control label={translate('Order direction')} htmlFor={`${prefix}-direction`}><select id={`${prefix}-direction`} className={controlClass} value={query.order.direction} onChange={(event) => updateQuery({ ...query, order: { field: query.order!.field, direction: event.target.value as 'asc' | 'desc' } })}><option value="asc">{translate('Ascending')}</option><option value="desc">{translate('Descending')}</option></select></Control>}
    </SettingsSection>
    <SettingsSection label={translate('Field value')}>
      <Control label={translate('Label field')} htmlFor={`${prefix}-label-field`}><Input className="min-h-11" id={`${prefix}-label-field`} value={query.label_field} maxLength={100} onChange={(event) => updateQuery({ ...query, label_field: event.target.value })} /></Control>
      <Control label={translate('Value field')} htmlFor={`${prefix}-value-field`}><Input className="min-h-11" id={`${prefix}-value-field`} value={query.value_field} maxLength={100} onChange={(event) => updateQuery({ ...query, value_field: event.target.value })} /></Control>
    </SettingsSection>
  </div>;
}

function SettingsSection({ label, enabled, onEnabledChange, disabled = false, hint, actions, children }: { label?: string; enabled?: boolean; onEnabledChange?: (enabled: boolean) => void; disabled?: boolean; hint?: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  const id = useId();
  return <section aria-label={label} className="min-w-0 space-y-2 border border-[var(--border)] bg-[var(--surface-2)] p-3">
    {(label || actions) && <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      {onEnabledChange ? <label className="flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={enabled !== false} disabled={disabled} aria-controls={id} aria-expanded={enabled !== false} onChange={(event) => onEnabledChange(event.target.checked)} />{label}</label> : label && <h3 className="text-sm font-medium">{label}</h3>}
      {actions}
    </div>}
    {hint && <p className="text-xs text-[var(--text-secondary)]">{hint}</p>}
    <div id={id} hidden={enabled === false} className="min-w-0 space-y-3">{enabled !== false && children}</div>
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
  return choices ? <select aria-label={translate('Setting value')} className={controlClass} value={String(impact.value)} onChange={(event) => onChange(impactWithValue(impact, event.target.value))}>{choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select>
    : <Input className="min-h-11" aria-label={translate('Setting value')} type={impact.setting === 'input.edit_lock_seconds' ? 'number' : 'text'} min={impact.setting === 'input.edit_lock_seconds' ? 1 : undefined} max={impact.setting === 'input.edit_lock_seconds' ? 31_536_000 : undefined} value={Array.isArray(impact.value) ? impact.value.join(', ') : String(impact.value ?? '')} onChange={(event) => onChange(impactWithValue(impact, event.target.value))} />;
}

function SettingsTabs() {
  const translate = useFieldTranslation();
  return (
    <TabsList aria-label={translate('Field settings')} className="max-w-full flex-wrap gap-1 border-b border-[var(--border)] bg-[var(--surface-2)] px-2 pt-2">
      {tabs.map((item) => <TabsTrigger key={item.key} value={item.key} className="min-h-11 min-w-11 max-w-full shrink-0 whitespace-normal break-words px-2 text-[12px] sm:min-h-11">{staticLabel(item.label, translate)}</TabsTrigger>)}
    </TabsList>
  );
}

function Control({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return <div className="grid min-w-0 items-start gap-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-3"><label htmlFor={htmlFor} className="flex min-h-11 items-center break-words text-[13px] font-medium">{label}</label><div className="min-w-0">{children}{hint && <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{hint}</p>}</div></div>;
}

function Check({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <label className="flex min-h-11 items-center gap-2 text-[13px]"><input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /> {label}</label>;
}

function IconButton({ label, danger = false, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: React.ReactElement<{ className?: string }> }) {
  return <button type="button" aria-label={label} title={label} className={`grid h-11 w-11 shrink-0 place-items-center border border-[var(--border-strong)] bg-[var(--surface)] ${danger ? 'text-[var(--danger)]' : 'text-[var(--link)]'}`} onClick={onClick}>{children}</button>;
}

const controlClass = 'min-h-11 w-full rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px] focus:border-[var(--focus)] focus:outline-none focus:ring-1 focus:ring-[var(--focus)] disabled:bg-[var(--surface-2)] disabled:text-[var(--text-secondary)]';
const audienceControlClass = 'mt-1 min-h-11 w-full rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[13px] focus:border-[var(--focus)] focus:outline-none focus:ring-1 focus:ring-[var(--focus)] disabled:bg-[var(--surface-2)] disabled:text-[var(--text-secondary)]';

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
