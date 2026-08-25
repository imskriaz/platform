import { InvalidCommentInputError } from './errors.ts';
import {
  COMMENT_REACTIONS,
  COMMENT_STATUSES,
  type AdminCommentListInput,
  type CommentMeta,
  type CommentReaction,
  type CommentStatus,
  type CommentUpdatesInput,
  type EditCommentInput,
  type ModerateCommentInput,
  type PublicCommentListInput,
  type SubmitCommentInput,
  type SubscriptionInput,
} from './types.ts';

const POSITIVE_ID = /^[1-9][0-9]*$/u;
const REVISION = /^[A-Za-z0-9_-]{43}$/u;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const META_KEY = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const DECIMAL = /^-?(?:0|[1-9][0-9]{0,37})(?:\.[0-9]{1,18})?$/u;

export function positiveCommentId(value: unknown): value is string {
  return typeof value === 'string' && POSITIVE_ID.test(value);
}

export function publicCommentListInput(value: unknown): PublicCommentListInput {
  const input = record(value);
  const parent = nullableId(input.parent_comment_id);
  const afterId = optionalId(input.after_id);
  const limit = boundedInteger(input.limit, 1, 50);
  return {
    parentCommentId: parent,
    ...(afterId === undefined ? {} : { afterId }),
    limit,
  };
}

export function commentUpdatesInput(value: unknown): CommentUpdatesInput {
  const input = record(value);
  if (typeof input.updated_since !== 'string') invalid();
  const updatedSince = new Date(input.updated_since as string);
  if (Number.isNaN(updatedSince.valueOf())) invalid();
  const cursor = updateCursor(input.cursor);
  return {
    updatedSince,
    ...(cursor === undefined ? {} : { cursor }),
    limit: boundedInteger(input.limit, 1, 100),
  };
}

export function encodeCommentUpdateCursor(updatedAt: Date, id: string): string {
  return Buffer.from(`${updatedAt.toISOString()}\0${id}`, 'utf8').toString('base64url');
}

export function submitCommentInput(value: unknown): SubmitCommentInput {
  const input = record(value);
  if (typeof input.body_markdown !== 'string' || typeof input.idempotency_key !== 'string') invalid();
  const bodyMarkdown = input.body_markdown.trim();
  if (bodyMarkdown.length === 0 || bodyMarkdown.length > 32_768) invalid();
  if (!IDEMPOTENCY_KEY.test(input.idempotency_key)) invalid();
  return {
    parentCommentId: nullableId(input.parent_comment_id),
    attachmentAssetId: nullableId(input.attachment_asset_id),
    bodyMarkdown,
    idempotencyKey: input.idempotency_key,
  };
}

export function editCommentInput(value: unknown): EditCommentInput {
  const input = record(value);
  if (typeof input.body_markdown !== 'string' || typeof input.revision !== 'string') invalid();
  const bodyMarkdown = input.body_markdown.trim();
  if (bodyMarkdown.length === 0 || bodyMarkdown.length > 32_768 || !REVISION.test(input.revision)) invalid();
  return {
    attachmentAssetId: nullableId(input.attachment_asset_id),
    bodyMarkdown,
    revision: input.revision,
  };
}

export function moderateCommentInput(value: unknown): ModerateCommentInput {
  const input = record(value);
  if (!commentStatus(input.status) || typeof input.revision !== 'string' || !REVISION.test(input.revision)) invalid();
  return { status: input.status as CommentStatus, revision: input.revision as string };
}

export function adminCommentListInput(value: unknown): AdminCommentListInput {
  const input = record(value);
  const postId = optionalId(input.post_id);
  const status = input.status === undefined || input.status === '' ? undefined : input.status;
  if (status !== undefined && !commentStatus(status)) invalid();
  if (input.search !== undefined && (typeof input.search !== 'string' || [...input.search].length > 100)) invalid();
  return {
    ...(postId === undefined ? {} : { postId }),
    ...(status === undefined ? {} : { status }),
    ...(input.search === undefined || input.search === '' ? {} : { search: input.search.trim() }),
    limit: boundedInteger(input.limit, 1, 100),
    offset: boundedInteger(input.offset, 0, 100_000),
  };
}

export function commentReaction(value: unknown): CommentReaction | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !COMMENT_REACTIONS.includes(value as CommentReaction)) invalid();
  return value as CommentReaction;
}

export function subscriptionInput(value: unknown): SubscriptionInput {
  const input = record(value);
  if (typeof input.subscribed !== 'boolean') invalid();
  return { commentId: nullableId(input.comment_id), subscribed: input.subscribed };
}

export function commentMeta(value: unknown): CommentMeta {
  const input = record(value);
  if (typeof input.key !== 'string' || input.key.length > 120 || !META_KEY.test(input.key)) invalid();
  const metaValue = record(input.value);
  const kind = metaValue.kind;
  const candidate = metaValue.value;
  if (kind === 'text' && typeof candidate === 'string' && candidate.length <= 16_384) {
    return { key: input.key, value: { kind, value: candidate } };
  }
  if (kind === 'integer' && typeof candidate === 'number' && Number.isSafeInteger(candidate)) {
    return { key: input.key, value: { kind, value: candidate } };
  }
  if (kind === 'decimal' && typeof candidate === 'string' && DECIMAL.test(candidate)) {
    return { key: input.key, value: { kind, value: candidate } };
  }
  if (kind === 'boolean' && typeof candidate === 'boolean') {
    return { key: input.key, value: { kind, value: candidate } };
  }
  if (kind === 'timestamp' && typeof candidate === 'string' && !Number.isNaN(Date.parse(candidate))) {
    return { key: input.key, value: { kind, value: new Date(candidate).toISOString() } };
  }
  if (kind === 'json' && jsonSize(candidate) <= 16_384) {
    return { key: input.key, value: { kind, value: candidate } };
  }
  invalid();
}

export function metaKey(value: unknown): string {
  if (typeof value !== 'string' || value.length > 120 || !META_KEY.test(value)) invalid();
  return value;
}

export function commentRevision(value: unknown): string {
  if (typeof value !== 'string' || !REVISION.test(value)) invalid();
  return value;
}

function commentStatus(value: unknown): value is CommentStatus {
  return typeof value === 'string' && COMMENT_STATUSES.includes(value as CommentStatus);
}

function nullableId(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (!positiveCommentId(value)) invalid();
  return value as string;
}

function optionalId(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (!positiveCommentId(value)) invalid();
  return value as string;
}

function updateCursor(value: unknown): { updatedAt: Date; id: string } | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z0-9_-]+$/u.test(value)) invalid();
  let decoded: string;
  try {
    decoded = Buffer.from(value, 'base64url').toString('utf8');
  } catch {
    invalid();
  }
  const [timestamp, id, ...extra] = decoded.split('\0');
  const updatedAt = new Date(timestamp ?? '');
  if (extra.length !== 0 || !positiveCommentId(id) || Number.isNaN(updatedAt.valueOf())) invalid();
  return { updatedAt, id };
}

function boundedInteger(value: unknown, minimum: number, maximum: number): number {
  const candidate = typeof value === 'string' && /^\d+$/u.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(candidate) || (candidate as number) < minimum || (candidate as number) > maximum) invalid();
  return candidate as number;
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function jsonSize(value: unknown): number {
  try {
    const serialized = JSON.stringify(value);
    return serialized === undefined ? Number.POSITIVE_INFINITY : Buffer.byteLength(serialized, 'utf8');
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function invalid(): never {
  throw new InvalidCommentInputError();
}
