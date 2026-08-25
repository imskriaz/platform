import type { PostTypeDefinition } from '@alumnicommons/api-client';

export type ContentListFeatures = Readonly<{
  hierarchical: boolean;
  title: boolean;
  editor: boolean;
  excerpt: boolean;
  pageAttributes: boolean;
  author: boolean;
  categories: boolean;
  tags: boolean;
  comments: boolean;
  featuredMedia: boolean;
}>;

export type ContentHierarchyRow<Item> = Readonly<{
  item: Item;
  depth: number;
}>;

export type ContentListPreferences = Readonly<{
  pageSize: 25 | 50 | 100 | 200;
  hiddenColumns: readonly string[];
}>;

const CONTENT_LIST_PREFERENCE_LIMIT = 1_000;
const CONTENT_LIST_COLUMN_KEY = /^[a-z][a-z0-9_-]{0,39}$/u;

export function findPostTypeDefinition(
  definitions: readonly PostTypeDefinition[] | undefined,
  postType: string,
) {
  return definitions?.find((definition) => definition.key === postType);
}

export function contentListFeatures(
  definition: PostTypeDefinition | undefined,
): ContentListFeatures {
  return {
    hierarchical: definition?.hierarchical ?? false,
    title: definition?.editor_features.includes('title') ?? false,
    editor: definition?.editor_features.includes('editor') ?? false,
    excerpt: definition?.editor_features.includes('excerpt') ?? false,
    pageAttributes: definition?.editor_features.includes('page-attributes') ?? false,
    author: definition?.editor_features.includes('author') ?? false,
    categories: definition?.taxonomies.includes('category') ?? false,
    tags: definition?.taxonomies.includes('tag') ?? false,
    comments: definition?.editor_features.includes('comments') ?? false,
    featuredMedia: definition?.editor_features.includes('thumbnail') ?? false,
  };
}

export function contentTypeLabels(
  definition: PostTypeDefinition | undefined,
  postType: string,
) {
  if (definition) {
    return {
      plural: definition.labels.name,
      singular: definition.labels.singular_name,
    };
  }

  const singular = postType
    .split(/[._-]/u)
    .filter(Boolean)
    .map((part) => `${part[0]!.toUpperCase()}${part.slice(1)}`)
    .join(' ') || 'Content';
  return { plural: `${singular}s`, singular };
}

export function contentListPreferenceKey(postType: string) {
  return `alumnicommons.admin.content-list.${postType}`;
}

export function parseContentListPreferences(value: string | null): ContentListPreferences {
  const fallback: ContentListPreferences = { pageSize: 50, hiddenColumns: [] };
  if (!value || value.length > CONTENT_LIST_PREFERENCE_LIMIT) return fallback;
  try {
    const parsed = JSON.parse(value) as { pageSize?: unknown; hiddenColumns?: unknown };
    const pageSize = [25, 50, 100, 200].includes(parsed.pageSize as number)
      ? parsed.pageSize as ContentListPreferences['pageSize']
      : 50;
    const hiddenColumns = Array.isArray(parsed.hiddenColumns)
      ? [...new Set(parsed.hiddenColumns.filter(
        (column): column is string => typeof column === 'string' && CONTENT_LIST_COLUMN_KEY.test(column),
      ))].slice(0, 20)
      : [];
    return { pageSize, hiddenColumns };
  } catch {
    return fallback;
  }
}

export function serializeContentListPreferences(
  pageSize: number,
  hiddenColumns: ReadonlySet<string>,
) {
  return JSON.stringify({
    pageSize: [25, 50, 100, 200].includes(pageSize) ? pageSize : 50,
    hiddenColumns: [...hiddenColumns].filter((column) => CONTENT_LIST_COLUMN_KEY.test(column)).slice(0, 20),
  });
}

/**
 * Groups the visible page of a hierarchical list without assuming that the
 * API returned parents before children. Children whose parents fall outside
 * the bounded page retain one visible nesting level; cycles degrade safely
 * instead of hiding records.
 */
export function arrangeContentHierarchy<
  Item extends Readonly<{ id: string; parent_post_id: string | null }>,
>(items: readonly Item[], hierarchical: boolean): ContentHierarchyRow<Item>[] {
  if (!hierarchical) return items.map((item) => ({ item, depth: 0 }));

  const itemById = new Map(items.map((item) => [item.id, item]));
  const childrenByParent = new Map<string, Item[]>();
  const roots: Array<{ item: Item; depth: number }> = [];

  for (const item of items) {
    const parentId = item.parent_post_id;
    if (!parentId || parentId === item.id || !itemById.has(parentId)) {
      roots.push({ item, depth: parentId && parentId !== item.id ? 1 : 0 });
      continue;
    }
    const children = childrenByParent.get(parentId) ?? [];
    children.push(item);
    childrenByParent.set(parentId, children);
  }

  const rows: ContentHierarchyRow<Item>[] = [];
  const visited = new Set<string>();
  const visit = (item: Item, depth: number) => {
    if (visited.has(item.id)) return;
    visited.add(item.id);
    rows.push({ item, depth });
    for (const child of childrenByParent.get(item.id) ?? []) visit(child, depth + 1);
  };

  for (const root of roots) visit(root.item, root.depth);
  for (const item of items) visit(item, 0);
  return rows;
}
