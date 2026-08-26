import {
  InvalidMemberTypeInputError,
  MemberTypeConflictError,
  MemberTypeForbiddenError,
  MemberTypeNotFoundError,
} from './member-type-errors.ts';
import type {
  EffectiveMemberType,
  MemberTypeActor,
  MemberTypeAuthorizer,
  MemberTypeDefinition,
  MemberTypeRepository,
  MemberTypeScope,
} from './member-type-types.ts';
import { memberTypeKey, memberTypeRevision, memberTypeScope, saveMemberTypeInput } from './member-type-validation.ts';

export class MemberTypeService {
  readonly #repository: MemberTypeRepository;
  readonly #authorizer: MemberTypeAuthorizer;

  constructor(
    repository: MemberTypeRepository,
    authorizer: MemberTypeAuthorizer,
  ) {
    this.#repository = repository;
    this.#authorizer = authorizer;
  }

  async listEffective(networkId: string, actor: MemberTypeActor): Promise<readonly EffectiveMemberType[]> {
    const network = memberTypeScope({ scope_type: 'network', network_id: networkId });
    await this.#require(actor, network, 'view');
    const context = transactionContext(actor, network);
    return this.#repository.listEffective(network.network_id!, context);
  }

  async list(scopeValue: MemberTypeScope, actor: MemberTypeActor): Promise<readonly MemberTypeDefinition[]> {
    const scope = memberTypeScope(scopeValue);
    await this.#require(actor, scope, 'view');
    return this.#repository.list(scope, transactionContext(actor, scope));
  }

  async save(scopeValue: MemberTypeScope, actor: MemberTypeActor, rawInput: unknown): Promise<MemberTypeDefinition> {
    const scope = memberTypeScope(scopeValue);
    await this.#require(actor, scope, 'manage');
    const input = saveMemberTypeInput(rawInput);
    if (scope.scope_type === 'platform' && input.definition_state !== 'defined') {
      throw new InvalidMemberTypeInputError();
    }
    return this.#repository.save(scope, input, transactionContext(actor, scope));
  }

  async delete(scopeValue: MemberTypeScope, actor: MemberTypeActor, rawKey: string, rawRevision: string): Promise<void> {
    const scope = memberTypeScope(scopeValue);
    const key = memberTypeKey(rawKey);
    await this.#require(actor, scope, 'manage');
    const context = transactionContext(actor, scope);
    const definition = await this.#repository.get(scope, key, context);
    if (!definition) throw new MemberTypeNotFoundError();
    if (definition.definition_state === 'defined' && definition.is_default) {
      throw new MemberTypeConflictError('A default member type cannot be deleted.');
    }
    await this.#repository.delete(scope, key, memberTypeRevision(rawRevision), context);
  }

  async assign(networkIdValue: string, userIdValue: string, actor: MemberTypeActor, rawKey: unknown): Promise<void> {
    const network = memberTypeScope({ scope_type: 'network', network_id: networkIdValue });
    const userId = positiveId(userIdValue);
    const key = rawKey === null ? null : memberTypeKey(String(rawKey));
    await this.#require(actor, network, 'assign');
    await this.#repository.assign(
      network.network_id!,
      userId,
      key,
      transactionContext(actor, network),
    );
  }

  async #require(
    actor: MemberTypeActor,
    scope: MemberTypeScope,
    action: 'view' | 'manage' | 'assign',
  ): Promise<void> {
    const allowed = action === 'view'
      ? await this.#authorizer.can_view(actor, scope)
      : action === 'manage'
        ? await this.#authorizer.can_manage(actor, scope)
        : await this.#authorizer.can_assign(actor, scope);
    if (!allowed) throw new MemberTypeForbiddenError();
  }
}

function positiveId(value: string): string {
  if (!/^[1-9][0-9]{0,18}$/u.test(value)) throw new InvalidMemberTypeInputError();
  return value;
}

function transactionContext(actor: MemberTypeActor, scope: MemberTypeScope) {
  return {
    userId: actor.user_id,
    networkId: scope.network_id,
    platformAdmin: actor.platform_admin,
    networkAdmin: actor.network_admin,
  };
}
