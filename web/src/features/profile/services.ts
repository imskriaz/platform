import {
  apiRequest,
  type EffectiveMemberType,
  type MemberTypeDefinition,
  type SaveMemberTypeInput,
} from '@platform/api-client';
import type {
  MemberType,
  MemberTypeAdminService,
  MemberTypeDraft,
  MemberTypeScope,
  ProfilePage,
} from './types';

export const memberTypeAdminService: MemberTypeAdminService = {
  async list(scope, request, signal) {
    const values = scope === 'platform'
      ? await apiRequest<MemberTypeDefinition[]>('/api/v1/admin/platform/member-types', { signal })
      : await apiRequest<EffectiveMemberType[]>('/api/v1/admin/network/member-types', { signal });
    const normalized = values.map((value) => memberType(value, scope));
    const search = request.search.trim().toLowerCase();
    const filtered = normalized.filter((value) => (
      (!request.status || value.status === request.status)
      && (!search || `${value.name} ${value.pluralName} ${value.description} ${value.key}`.toLowerCase().includes(search))
    ));
    return page(filtered, request.offset, request.limit);
  },

  async save(scope, draft) {
    const path = scope === 'platform'
      ? '/api/v1/admin/platform/member-types'
      : '/api/v1/admin/network/member-types';
    const saved = await apiRequest<MemberTypeDefinition>(path, {
      method: 'PUT',
      body: JSON.stringify(memberTypeInput(draft)),
    });
    return memberType(saved, scope);
  },

  remove(scope, key, revision) {
    const prefix = scope === 'platform'
      ? '/api/v1/admin/platform/member-types'
      : '/api/v1/admin/network/member-types';
    return apiRequest<void>(
      `${prefix}/${encodeURIComponent(key)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    );
  },
};

function memberTypeInput(draft: MemberTypeDraft): SaveMemberTypeInput {
  return {
    member_type_key: draft.key,
    definition_state: 'defined',
    singular_name: draft.name,
    plural_name: draft.pluralName,
    description: draft.description,
    status: draft.status,
    is_default: draft.isDefault,
    allow_self_selection: draft.selfSelectable,
    directory_visibility: draft.directoryVisibility,
    directory_filterable: draft.directoryFilterable,
    sort_order: draft.sortOrder,
    ...(draft.revision ? { revision: draft.revision } : {}),
  };
}

function memberType(value: MemberTypeDefinition | EffectiveMemberType, scope: MemberTypeScope): MemberType {
  if (value.definition_state !== 'defined'
    || value.singular_name === undefined
    || value.plural_name === undefined
    || value.description === undefined
    || value.status === undefined
    || value.is_default === undefined
    || value.allow_self_selection === undefined
    || value.directory_visibility === undefined
    || value.directory_filterable === undefined
    || value.sort_order === undefined) {
    throw new Error('A Member Type response is incomplete.');
  }
  const effective = 'source_scope' in value;
  return {
    key: value.member_type_key,
    name: value.singular_name,
    pluralName: value.plural_name,
    description: value.description,
    status: value.status,
    source: effective ? value.source_scope : scope,
    inherited: effective ? value.inherited : false,
    isDefault: value.is_default,
    selfSelectable: value.allow_self_selection,
    directoryVisibility: value.directory_visibility,
    directoryFilterable: value.directory_filterable,
    sortOrder: value.sort_order,
    assignedUsers: value.assignment_count,
    revision: value.revision,
  };
}

function page<T>(items: T[], offset: number, limit: number): ProfilePage<T> {
  return { items: items.slice(offset, offset + limit), total: items.length };
}
