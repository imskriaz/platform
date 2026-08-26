import type { TransactionContext } from '../../database/pool.ts';

export const MEMBER_TYPE_SCOPE_TYPES = ['platform', 'network'] as const;
export type MemberTypeScopeType = (typeof MEMBER_TYPE_SCOPE_TYPES)[number];
export type MemberTypeScope = { scope_type: MemberTypeScopeType; network_id?: string };

type MemberTypeRecordBase = {
  member_type_key: string;
  scope_type: MemberTypeScopeType;
  network_id?: string;
  assignment_count: number;
  revision: string;
};

export type DefinedMemberType = MemberTypeRecordBase & {
  definition_state: 'defined';
  singular_name: string;
  plural_name: string;
  description: string;
  status: 'active' | 'inactive';
  is_default: boolean;
  allow_self_selection: boolean;
  directory_visibility: 'visible' | 'hidden';
  directory_filterable: boolean;
  sort_order: number;
};

export type MemberTypeDirective = MemberTypeRecordBase & { definition_state: 'inherit' | 'deleted' };
export type MemberTypeDefinition = DefinedMemberType | MemberTypeDirective;
export type EffectiveMemberType = Omit<DefinedMemberType, 'scope_type' | 'network_id'> & {
  source_scope: MemberTypeScopeType;
  inherited: boolean;
};
export type SaveMemberTypeInput = (
  | Omit<DefinedMemberType, 'scope_type' | 'network_id' | 'assignment_count' | 'revision'>
  | Omit<MemberTypeDirective, 'scope_type' | 'network_id' | 'assignment_count' | 'revision'>
) & { revision?: string };

export type MemberTypeActor = {
  user_id: string;
  network_id?: string;
  platform_admin: boolean;
  network_admin: boolean;
};
export interface MemberTypeAuthorizer {
  can_view(actor: MemberTypeActor, scope: MemberTypeScope): Promise<boolean>;
  can_manage(actor: MemberTypeActor, scope: MemberTypeScope): Promise<boolean>;
  can_assign(actor: MemberTypeActor, scope: MemberTypeScope): Promise<boolean>;
}
export interface MemberTypeRepository {
  list(scope: MemberTypeScope, context: TransactionContext): Promise<readonly MemberTypeDefinition[]>;
  listEffective(networkId: string, context: TransactionContext): Promise<readonly EffectiveMemberType[]>;
  get(scope: MemberTypeScope, memberTypeKey: string, context: TransactionContext): Promise<MemberTypeDefinition | undefined>;
  save(scope: MemberTypeScope, input: SaveMemberTypeInput, context: TransactionContext): Promise<MemberTypeDefinition>;
  assign(networkId: string, userId: string, memberTypeKey: string | null, context: TransactionContext): Promise<void>;
  delete(scope: MemberTypeScope, memberTypeKey: string, revision: string, context: TransactionContext): Promise<void>;
}
