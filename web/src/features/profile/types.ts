export type ProfilePage<T> = {
  items: T[];
  total: number;
};

export type ProfileListRequest = {
  search: string;
  offset: number;
  limit: number;
  status?: string;
};

export type MemberTypeScope = 'platform' | 'network';
export type MemberTypeStatus = 'active' | 'inactive';

export type MemberType = {
  key: string;
  name: string;
  pluralName: string;
  description: string;
  status: MemberTypeStatus;
  source: MemberTypeScope;
  inherited: boolean;
  isDefault: boolean;
  selfSelectable: boolean;
  directoryVisibility: 'visible' | 'hidden';
  directoryFilterable: boolean;
  sortOrder: number;
  assignedUsers: number;
  revision: string;
};

export type MemberTypeDraft = Pick<
  MemberType,
  | 'key'
  | 'name'
  | 'pluralName'
  | 'description'
  | 'status'
  | 'isDefault'
  | 'selfSelectable'
  | 'directoryVisibility'
  | 'directoryFilterable'
  | 'sortOrder'
> & { existing: boolean; revision?: string };

export interface MemberTypeAdminService {
  list(scope: MemberTypeScope, request: ProfileListRequest, signal?: AbortSignal): Promise<ProfilePage<MemberType>>;
  save(scope: MemberTypeScope, draft: MemberTypeDraft): Promise<MemberType>;
  remove(scope: MemberTypeScope, key: string, revision: string): Promise<void>;
}

export type ProfileServiceError = Error & {
  code?: string;
};
