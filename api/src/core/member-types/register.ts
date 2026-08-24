import type { MemberTypeService } from './service.ts';
import type { MemberTypesRegistration } from './types.ts';

export function registerMemberTypes(service: MemberTypeService): MemberTypesRegistration {
  return Object.freeze({ service });
}
