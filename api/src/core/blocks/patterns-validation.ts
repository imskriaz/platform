import { validateBlockTreeResponse } from '@platform/api-client/block-tree';
import { postCommandExpiry } from '@platform/api-client/post-creation-command';
import { BLOCK_PATTERN_LIMITS, InvalidBlockPatternError, type BlockPatternSummary, type CreateBlockPatternInput, type UpdateBlockPatternInput } from './patterns-types.ts';

export const BLOCK_RESOURCE_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
export const BLOCK_RESOURCE_REVISION = /^[A-Za-z0-9_-]{43}$/u;
export function blockPatternId(id: unknown): string {
  if (typeof id !== 'string' || !BLOCK_RESOURCE_UUID.test(id)) throw new InvalidBlockPatternError('The pattern identity is invalid.');
  return id;
}
export function blockPatternRevision(revision: unknown): string {
  if (typeof revision !== 'string' || !BLOCK_RESOURCE_REVISION.test(revision)) throw new InvalidBlockPatternError('The pattern revision is invalid.');
  return revision;
}
export function blockPatternLocale(locale: unknown): string {
  if (typeof locale !== 'string' || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new InvalidBlockPatternError('The pattern language is invalid.');
  return locale;
}
export function validateBlockPatternSummary(value: BlockPatternSummary): void {
  blockPatternId(value.id); blockPatternId(value.translation_group_id); blockPatternLocale(value.locale); blockPatternRevision(value.revision);
  if (value.published_revision !== null) blockPatternRevision(value.published_revision);
  if (!text(value.name, BLOCK_PATTERN_LIMITS.name, false) || !text(value.description, BLOCK_PATTERN_LIMITS.description, true)
    || !['copied', 'synced'].includes(value.mode) || !Number.isFinite(Date.parse(value.created_at)) || !Number.isFinite(Date.parse(value.updated_at))) invalid();
}
export function validateBlockPatternInput(value: unknown, create: true): CreateBlockPatternInput;
export function validateBlockPatternInput(value: unknown, create: false): UpdateBlockPatternInput;
export function validateBlockPatternInput(value: unknown, create: boolean): CreateBlockPatternInput | UpdateBlockPatternInput {
  const keys = create ? ['command_key', 'translation_group_id', 'locale', 'name', 'description', 'mode', 'blocks'] : ['revision', 'locale', 'name', 'description', 'mode', 'blocks'];
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) invalid();
  const input = value as CreateBlockPatternInput & UpdateBlockPatternInput;
  if (create) { if (!postCommandExpiry(input.command_key)) invalid(); if (input.translation_group_id !== null) blockPatternId(input.translation_group_id); }
  else blockPatternRevision(input.revision);
  blockPatternLocale(input.locale);
  if (!text(input.name, BLOCK_PATTERN_LIMITS.name, false) || !text(input.description, BLOCK_PATTERN_LIMITS.description, true)
    || !['copied', 'synced'].includes(input.mode) || !Array.isArray(input.blocks) || input.blocks.length === 0) invalid();
  try { validateBlockTreeResponse({ post_id: '1', revision: 'A'.repeat(43), blocks: input.blocks }); }
  catch { invalid(); }
  if (input.blocks.some(block => block.block_type === 'core.pattern') || Buffer.byteLength(JSON.stringify(input.blocks)) > BLOCK_PATTERN_LIMITS.bytes) invalid();
  return structuredClone(input);
}
function text(value: unknown, maximum: number, empty: boolean): value is string {
  return typeof value === 'string' && value.length <= maximum * 2 && value === value.trim() && (empty || value.length > 0)
    && Array.from(value).length <= maximum && !/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value);
}
function invalid(): never { throw new InvalidBlockPatternError('The pattern is invalid or exceeds its bound.'); }
