import { postCommandExpiry } from '@platform/api-client/post-creation-command';
import { adminTermFieldLimits } from '@platform/api-client/validation';
import type {
  CreateAdminTermInput,
  CreatePostInput,
  ReplacePostTermAssignmentInput,
  UpdateAdminTermInput,
  UpdatePostInput,
} from '@platform/api-client';
import type {
  PostMutationInput,
  PostUpdateMutationInput,
  TermMutationInput,
  TermUpdateMutationInput,
} from './types.ts';
import { InvalidAdminContentInputError } from './errors.ts';

const postTypePattern = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;
const localePattern = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const revisionPattern = /^[A-Za-z0-9_-]{43}$/u;
const idPattern = /^[1-9][0-9]*$/u;
const taxonomyValues = ['category', 'tag'] as const;

export function normalizeCreatePost(input: CreatePostInput): PostMutationInput {
  validatePostShape(input, false);
  if (!postCommandExpiry(input.command_key)) invalid();
  const value = {
    ...input,
    post_type: input.post_type.trim().toLowerCase(),
    locale: input.locale.trim(),
    title: input.title.trim(),
    slug: input.slug.trim().toLowerCase(),
    excerpt: (input.excerpt ?? '').trim(),
    body_markdown: input.body_markdown,
    visibility: input.visibility.trim().toLowerCase() as CreatePostInput['visibility'],
    category_term_ids: canonicalIds(input.category_term_ids),
    tag_term_ids: canonicalIds(input.tag_term_ids),
    distribution_site_ids: canonicalIds(input.distribution_site_ids),
    translation_post_id: normalizeOptionalId(input.translation_post_id),
    parent_post_id: normalizeOptionalId(input.parent_post_id),
    ...(input.template_key === undefined ? {} : { template_key: input.template_key.trim().toLowerCase() }),
    ...(input.post_format === undefined ? {} : { post_format: input.post_format.trim().toLowerCase() as CreatePostInput['post_format'] }),
  } satisfies PostMutationInput;
  if (!postTypePattern.test(value.post_type) || value.post_type.length > 60) invalid();
  if (!localePattern.test(value.locale)) invalid();
  if (!['public', 'private'].includes(value.visibility)) invalid();
  validateContent(value.title, value.slug, value.excerpt, value.body_markdown);
  validateMenuOrder(value.menu_order);
  validatePresentation(value.template_key ?? 'default', value.post_format ?? 'standard');
  return value;
}

export function normalizeUpdatePost(input: UpdatePostInput): PostUpdateMutationInput {
  validatePostShape(input, true);
  const value = {
    ...input,
    locale: input.locale.trim(),
    title: input.title.trim(),
    slug: input.slug.trim().toLowerCase(),
    excerpt: (input.excerpt ?? '').trim(),
    body_markdown: input.body_markdown,
    visibility: input.visibility.trim().toLowerCase() as UpdatePostInput['visibility'],
    status: input.status.trim().toLowerCase() as UpdatePostInput['status'],
    revision: input.revision.trim(),
    category_term_ids: canonicalIds(input.category_term_ids),
    tag_term_ids: canonicalIds(input.tag_term_ids),
    expected_category_term_ids: canonicalIds(input.expected_category_term_ids),
    expected_tag_term_ids: canonicalIds(input.expected_tag_term_ids),
    distribution_site_ids: canonicalIds(input.distribution_site_ids),
    translation_post_id: normalizeOptionalId(input.translation_post_id),
    parent_post_id: normalizeOptionalId(input.parent_post_id),
    ...(input.template_key === undefined ? {} : { template_key: input.template_key.trim().toLowerCase() }),
    ...(input.post_format === undefined ? {} : { post_format: input.post_format.trim().toLowerCase() as UpdatePostInput['post_format'] }),
  } satisfies PostUpdateMutationInput;
  if (!revisionPattern.test(value.revision) || !localePattern.test(value.locale)) invalid();
  if (!['draft', 'published', 'archived'].includes(value.status)) invalid();
  if (!['public', 'private'].includes(value.visibility)) invalid();
  validateContent(value.title, value.slug, value.excerpt, value.body_markdown);
  validateMenuOrder(value.menu_order);
  validatePresentation(value.template_key ?? 'default', value.post_format ?? 'standard');
  if (value.published_at !== null) {
    const publishedAt = new Date(value.published_at);
    const latest = Date.now() + 10 * 365 * 24 * 60 * 60 * 1_000;
    if (Number.isNaN(publishedAt.valueOf()) || publishedAt.valueOf() < 0 || publishedAt.valueOf() > latest) invalid();
  }
  return value;
}

export function normalizeCreateTerm(input: CreateAdminTermInput): TermMutationInput {
  validateTermShape(input, false);
  const value = {
    ...input,
    taxonomy: input.taxonomy.trim().toLowerCase() as CreateAdminTermInput['taxonomy'],
    locale: input.locale.trim(),
    parent_term_id: normalizeOptionalId(input.parent_term_id),
    translation_term_id: normalizeOptionalId(input.translation_term_id),
    name: input.name.trim(),
    slug: input.slug.trim().toLowerCase(),
    description: (input.description === undefined ? '' : input.description).trim(),
    sort_order: input.sort_order === undefined ? 0 : input.sort_order,
  } satisfies TermMutationInput;
  validateTaxonomy(value.taxonomy);
  if (!localePattern.test(value.locale)) invalid();
  validateTermText(value.name, value.slug, value.description, value.parent_term_id, value.taxonomy);
  if (!Number.isSafeInteger(value.sort_order) || value.sort_order < 0 || value.sort_order > 1_000_000) invalid();
  return value;
}

export function normalizeUpdateTerm(input: UpdateAdminTermInput): TermUpdateMutationInput {
  validateTermShape(input, true);
  const value = {
    ...input,
    revision: input.revision.trim(),
    parent_term_id: normalizeOptionalId(input.parent_term_id),
    name: input.name.trim(),
    slug: input.slug.trim().toLowerCase(),
    description: (input.description === undefined ? '' : input.description).trim(),
    sort_order: input.sort_order === undefined ? 0 : input.sort_order,
    status: input.status.trim().toLowerCase() as UpdateAdminTermInput['status'],
  } satisfies TermUpdateMutationInput;
  if (!revisionPattern.test(value.revision) || !['active', 'inactive'].includes(value.status)) invalid();
  validateTermText(value.name, value.slug, value.description, value.parent_term_id, undefined);
  if (!Number.isSafeInteger(value.sort_order) || value.sort_order < 0 || value.sort_order > 1_000_000) invalid();
  return value;
}

export function normalizeAssignment(input: ReplacePostTermAssignmentInput): ReplacePostTermAssignmentInput {
  if (!input || typeof input !== 'object' || typeof input.taxonomy !== 'string') invalid();
  const value = {
    ...input,
    taxonomy: input.taxonomy.trim().toLowerCase() as ReplacePostTermAssignmentInput['taxonomy'],
    expected_term_ids: canonicalIds(input.expected_term_ids),
    term_ids: canonicalIds(input.term_ids),
  } satisfies ReplacePostTermAssignmentInput;
  validateTaxonomy(value.taxonomy);
  return value;
}

function validateContent(title: string, slug: string, excerpt: string, body: string): void {
  if (
    characterCount(title) > 300
    || characterCount(excerpt) > 1_000
    || characterCount(body) > 32_768
  ) invalid();
  if (!validSlug(slug, 180)) invalid();
}

function validateMenuOrder(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) invalid();
}

function validatePresentation(templateKey: string, postFormat: string): void {
  if (!/^[a-z][a-z0-9-]{0,99}$/u.test(templateKey)) invalid();
  if (!['standard', 'aside', 'gallery', 'link', 'image', 'quote', 'status', 'video', 'audio', 'chat'].includes(postFormat)) invalid();
}

function validateTermText(
  name: string,
  slug: string,
  description: string,
  parentTermId: string | null | undefined,
  taxonomy: 'category' | 'tag' | undefined,
): void {
  if (
    characterCount(name) < 1
    || characterCount(name) > adminTermFieldLimits.name
    || characterCount(description) > adminTermFieldLimits.description
    || !validSlug(slug, adminTermFieldLimits.slug)
  ) invalid();
  if (parentTermId !== null && parentTermId !== undefined && !idPattern.test(parentTermId)) invalid();
  if (taxonomy === 'tag' && parentTermId !== null && parentTermId !== undefined) invalid();
}

function validSlug(value: string, maximum: number): boolean {
  return value.length > 0
    && value.length <= maximum
    && !value.includes('--')
    && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
}

function characterCount(value: string): number {
  return [...value].length;
}

const maximumDatabaseId = BigInt('9223372036854775807');

export function isPositiveContentId(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 19 && idPattern.test(value) && BigInt(value) <= maximumDatabaseId;
}

function validateTaxonomy(value: string): asserts value is 'category' | 'tag' {
  if (!taxonomyValues.includes(value as (typeof taxonomyValues)[number])) invalid();
}

function canonicalIds(values: readonly string[]): string[] {
  if (!Array.isArray(values) || values.length > 100) invalid();
  const normalized = values.map((value) => {
    if (typeof value !== 'string') invalid();
    const candidate = value.trim();
    if (!isPositiveContentId(candidate)) invalid();
    return candidate;
  });
  if (new Set(normalized).size !== normalized.length) invalid();
  return normalized.sort((left, right) => {
    const a = BigInt(left);
    const b = BigInt(right);
    return a < b ? -1 : a > b ? 1 : 0;
  });
}

function normalizeOptionalId(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') invalid();
  if (value.trim() === '') return null;
  const normalized = value.trim();
  if (!isPositiveContentId(normalized)) invalid();
  return normalized;
}

function invalid(): never {
  throw new InvalidAdminContentInputError();
}


function validatePostShape(input: unknown, update: boolean): void {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid();
  const value = input as Record<string, unknown>;
  for (const key of ['locale', 'title', 'slug', 'body_markdown', 'visibility', ...(update ? ['revision', 'status'] : ['post_type'])]) {
    if (typeof value[key] !== 'string') invalid();
  }
  for (const key of ['excerpt', 'template_key', 'post_format']) {
    if (value[key] !== undefined && typeof value[key] !== 'string') invalid();
  }
  for (const key of ['parent_post_id', 'translation_post_id']) {
    if (value[key] !== undefined && value[key] !== null && typeof value[key] !== 'string') invalid();
  }
  if (update && value.published_at !== null && typeof value.published_at !== 'string') invalid();
}

function validateTermShape(input: CreateAdminTermInput | UpdateAdminTermInput, update: boolean): void {
  if (!input || typeof input !== 'object') invalid();
  const required = update ? ['name', 'slug', 'revision', 'status'] : ['name', 'slug', 'taxonomy', 'locale'];
  const value = input as unknown as Record<string, unknown>;
  if (required.some((key) => typeof value[key] !== 'string')) invalid();
  if (value.description !== undefined && typeof value.description !== 'string') invalid();
  if (value.sort_order !== undefined && (typeof value.sort_order !== 'number' || !Number.isSafeInteger(value.sort_order))) invalid();
}
