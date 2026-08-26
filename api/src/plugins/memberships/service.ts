import { MembershipEligibilityEvaluator } from './eligibility.ts';
import {
  MembershipConflictError,
  MembershipForbiddenError,
  MembershipIneligibleError,
  MembershipNotFoundError,
} from './errors.ts';
import { assertLifecyclePersistenceContract, membershipTransactionContext } from './repository.ts';
import type {
  MembershipActor,
  MembershipAuthorizer,
  MembershipActivation,
  MembershipListQuery,
  MembershipPage,
  NetworkPlan,
  NetworkPlanRepository,
  NetworkSubscription,
  NetworkSubscriptionSummary,
  NetworkSubscriptionListQuery,
  NetworkSubscriptionRepository,
  SaveNetworkPlanInput,
  SaveUserMembershipPlanInput,
  UserMembership,
  UserMembershipSummary,
  UserMembershipLifecycleChange,
  UserMembershipPlan,
  UserMembershipPlanRepository,
  UserMembershipPlanOptions,
  UserMembershipRepository,
} from './types.ts';
import {
  endUserMembershipCommand,
  membershipId,
  membershipCommandRequestHash,
  membershipKey,
  membershipListQuery,
  membershipRevision,
  networkPlanInput,
  networkSubscriptionCommand,
  networkSubscriptionListQuery,
  startUserMembershipCommand,
  userMembershipPlanInput,
} from './validation.ts';

export class NetworkPlanService {
  readonly #repository: NetworkPlanRepository;
  readonly #authorizer: MembershipAuthorizer;

  constructor(repository: NetworkPlanRepository, authorizer: MembershipAuthorizer) {
    this.#repository = repository;
    this.#authorizer = authorizer;
  }

  async list(actor: MembershipActor): Promise<readonly NetworkPlan[]> {
    await this.#requireManage(actor);
    return this.#repository.list(membershipTransactionContext(actor));
  }

  async save(actor: MembershipActor, rawInput: unknown): Promise<NetworkPlan> {
    await this.#requireManage(actor);
    return this.#repository.save(
      networkPlanInput(rawInput) as SaveNetworkPlanInput,
      membershipTransactionContext(actor),
    );
  }

  async #requireManage(actor: MembershipActor): Promise<void> {
    if (!await this.#authorizer.can_manage_network_plans(actor)) throw new MembershipForbiddenError();
  }
}

export class NetworkSubscriptionService {
  readonly #repository: NetworkSubscriptionRepository;
  readonly #authorizer: MembershipAuthorizer;

  constructor(repository: NetworkSubscriptionRepository, authorizer: MembershipAuthorizer) {
    this.#repository = repository;
    this.#authorizer = authorizer;
  }

  async list(actor: MembershipActor, rawQuery: unknown): Promise<MembershipPage<NetworkSubscriptionSummary>> {
    if (!await this.#authorizer.can_manage_network_plans(actor)) throw new MembershipForbiddenError();
    return this.#repository.list(
      networkSubscriptionListQuery(rawQuery) as NetworkSubscriptionListQuery,
      membershipTransactionContext(actor),
    );
  }

  async get(actor: MembershipActor, rawNetworkId: string): Promise<NetworkSubscription | undefined> {
    const networkId = membershipId(rawNetworkId);
    if (!await this.#authorizer.can_read_network_subscription(actor, networkId)) {
      throw new MembershipForbiddenError();
    }
    return this.#repository.get(networkId, membershipTransactionContext(actor, networkId));
  }

  async apply(actor: MembershipActor, rawCommand: unknown): Promise<NetworkSubscription> {
    const command = networkSubscriptionCommand(rawCommand);
    if (!await this.#authorizer.can_manage_network_subscription(actor, command.network_id)) {
      throw new MembershipForbiddenError();
    }
    return this.#repository.apply(command, membershipTransactionContext(actor, command.network_id));
  }
}

export class UserMembershipPlanService {
  readonly #repository: UserMembershipPlanRepository;
  readonly #authorizer: MembershipAuthorizer;
  readonly #activation: MembershipActivation;

  constructor(repository: UserMembershipPlanRepository, authorizer: MembershipAuthorizer, activation: MembershipActivation) {
    this.#repository = repository;
    this.#authorizer = authorizer;
    this.#activation = activation;
  }

  async list(actor: MembershipActor, rawNetworkId: string, rawQuery: unknown): Promise<MembershipPage<UserMembershipPlan>> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireView(actor, networkId);
    return this.#repository.list(networkId, membershipListQuery(rawQuery), membershipTransactionContext(actor, networkId));
  }

  async get(actor: MembershipActor, rawNetworkId: string, rawPlanKey: string): Promise<UserMembershipPlan> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireView(actor, networkId);
    const plan = await this.#repository.getByKey(
      networkId,
      membershipKey(rawPlanKey),
      membershipTransactionContext(actor, networkId),
    );
    if (!plan) throw new MembershipNotFoundError();
    return plan;
  }

  async options(actor: MembershipActor, rawNetworkId: string): Promise<UserMembershipPlanOptions> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireView(actor, networkId);
    return this.#repository.options(networkId, membershipTransactionContext(actor, networkId));
  }

  async save(actor: MembershipActor, rawNetworkId: string, rawInput: unknown): Promise<UserMembershipPlan> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireManage(actor, networkId);
    return this.#repository.save(
      networkId,
      userMembershipPlanInput(rawInput) as SaveUserMembershipPlanInput,
      membershipTransactionContext(actor, networkId),
    );
  }

  async delete(actor: MembershipActor, rawNetworkId: string, rawPlanKey: string, rawRevision: string): Promise<void> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireManage(actor, networkId);
    await this.#repository.delete(
      networkId,
      membershipKey(rawPlanKey),
      membershipRevision(rawRevision),
      membershipTransactionContext(actor, networkId),
    );
  }

  async #requireView(actor: MembershipActor, networkId: string): Promise<void> {
    if (!await this.#authorizer.can_view_user_plans(actor, networkId)) throw new MembershipForbiddenError();
  }

  async #requireManage(actor: MembershipActor, networkId: string): Promise<void> {
    if (!await this.#authorizer.can_manage_user_plans(actor, networkId)) throw new MembershipForbiddenError();
  }
}

export class UserMembershipService {
  readonly #repository: UserMembershipRepository;
  readonly #authorizer: MembershipAuthorizer;
  readonly #eligibility: MembershipEligibilityEvaluator;
  readonly #activation: MembershipActivation;

  constructor(
    repository: UserMembershipRepository,
    authorizer: MembershipAuthorizer,
    activation: MembershipActivation,
    eligibility = new MembershipEligibilityEvaluator(),
  ) {
    this.#repository = repository;
    this.#authorizer = authorizer;
    this.#activation = activation;
    this.#eligibility = eligibility;
  }

  async list(actor: MembershipActor, rawNetworkId: string, rawQuery: unknown): Promise<MembershipPage<UserMembershipSummary>> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireView(actor, networkId);
    return this.#repository.list(
      networkId,
      membershipListQuery(rawQuery),
      membershipTransactionContext(actor, networkId),
    );
  }

  async get(actor: MembershipActor, rawNetworkId: string, rawMembershipId: string): Promise<UserMembershipSummary> {
    const networkId = membershipId(rawNetworkId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireView(actor, networkId);
    const membership = await this.#repository.get(
      networkId,
      membershipId(rawMembershipId),
      membershipTransactionContext(actor, networkId),
    );
    if (!membership) throw new MembershipNotFoundError();
    return membership;
  }

  async start(actor: MembershipActor, rawCommand: unknown): Promise<UserMembership> {
    const command = startUserMembershipCommand(rawCommand);
    await this.#activation.assert_active(actor, command.network_id);
    await this.#requireManage(actor, command.network_id, command.user_id);
    return this.#repository.transact(
      membershipTransactionContext(actor, command.network_id),
      async (transaction) => {
        await transaction.lock_network_member(command.network_id, command.user_id);
        const requestHash = membershipCommandRequestHash(command);
        const replay = await transaction.get_command_replay_for_update({
          network_id: command.network_id,
          user_id: command.user_id,
          command_key: command.command_key,
          request_hash: requestHash,
          allowed_actions: ['activate', 'change'],
        });
        if (replay) return replay;
        const plan = await transaction.get_plan_by_key_for_update(
          command.network_id,
          command.user_membership_plan_key,
        );
        if (!plan) throw new MembershipNotFoundError('Membership plan was not found.');
        if (plan.status !== 'active') throw new MembershipConflictError('Membership plan is inactive.');
        if (actor.user_id === command.user_id
          && !actor.platform_admin
          && !actor.network_admin
          && !plan.allow_self_enrollment) {
          throw new MembershipForbiddenError();
        }
        const values = await transaction.get_eligibility_values(command.network_id, command.user_id);
        if (plan.eligibility_conditions && !this.#eligibility.matches(plan.eligibility_conditions, values)) {
          throw new MembershipIneligibleError();
        }
        const current = await transaction.get_current_for_update(command.network_id, command.user_id);
        if (current?.user_membership_plan_id === plan.id) {
          throw new MembershipConflictError('The user already has this active membership plan.');
        }
        const change: UserMembershipLifecycleChange = {
          action: current ? 'change' : 'activate',
          command_key: command.command_key,
          request_hash: requestHash,
          network_id: command.network_id,
          user_id: command.user_id,
          ...(current ? { expected_current_membership_id: current.id } : {}),
          user_membership_plan_id: plan.id,
          assigned_role_id: plan.assigned_role_id,
          exit_role_id: plan.exit_role_id,
          duration_days: plan.duration_days,
          entitlements: plan.entitlements,
          effective_at: command.effective_at,
          role_assignment_source: 'user_membership',
        };
        assertLifecyclePersistenceContract(change);
        return transaction.apply_lifecycle(change);
      },
    );
  }

  async end(actor: MembershipActor, rawCommand: unknown): Promise<UserMembership> {
    const command = endUserMembershipCommand(rawCommand);
    await this.#activation.assert_active(actor, command.network_id);
    await this.#requireManage(actor, command.network_id, command.user_id);
    return this.#repository.transact(
      membershipTransactionContext(actor, command.network_id),
      async (transaction) => {
        await transaction.lock_network_member(command.network_id, command.user_id);
        const requestHash = membershipCommandRequestHash(command);
        const replay = await transaction.get_command_replay_for_update({
          network_id: command.network_id,
          user_id: command.user_id,
          command_key: command.command_key,
          request_hash: requestHash,
          allowed_actions: [command.action],
        });
        if (replay) return replay;
        const current = await transaction.get_current_for_update(command.network_id, command.user_id);
        if (!current) throw new MembershipNotFoundError('Active user membership was not found.');
        const plan = await transaction.get_plan_by_id_for_update(
          command.network_id,
          current.user_membership_plan_id,
        );
        if (!plan) throw new MembershipNotFoundError('Membership plan was not found.');
        const change: UserMembershipLifecycleChange = {
          action: command.action,
          command_key: command.command_key,
          request_hash: requestHash,
          network_id: command.network_id,
          user_id: command.user_id,
          expected_current_membership_id: current.id,
          exit_role_id: plan.exit_role_id,
          entitlements: [],
          effective_at: command.effective_at,
          role_assignment_source: 'manual',
        };
        assertLifecyclePersistenceContract(change);
        return transaction.apply_lifecycle(change);
      },
    );
  }

  async entitlements(
    actor: MembershipActor,
    rawNetworkId: string,
    rawUserId: string,
  ) {
    const networkId = membershipId(rawNetworkId);
    const userId = membershipId(rawUserId);
    await this.#activation.assert_active(actor, networkId);
    await this.#requireManage(actor, networkId, userId);
    return this.#repository.transact(
      membershipTransactionContext(actor, networkId),
      async (transaction) => {
        const current = await transaction.get_current_for_update(networkId, userId);
        if (!current) return [];
        const now = Date.now();
        if (current.started_at === undefined || Date.parse(current.started_at) > now
          || (current.expires_at !== undefined && Date.parse(current.expires_at) <= now)) return [];
        const plan = await transaction.get_plan_by_id_for_update(networkId, current.user_membership_plan_id);
        return plan?.entitlements ?? [];
      },
    );
  }

  async #requireManage(actor: MembershipActor, networkId: string, userId: string): Promise<void> {
    if (!await this.#authorizer.can_manage_user_membership(actor, networkId, userId)) {
      throw new MembershipForbiddenError();
    }
  }

  async #requireView(actor: MembershipActor, networkId: string): Promise<void> {
    if (!await this.#authorizer.can_view_user_memberships(actor, networkId)) {
      throw new MembershipForbiddenError();
    }
  }
}
