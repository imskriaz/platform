import assert from 'node:assert/strict';
import test from 'node:test';
import { networkSubscriptionAdminService, userMembershipAdminService } from './services.ts';
import { memberTypeAdminService } from '../profile/services.ts';

const request = { search: '', offset: 0, limit: 10 };
const reads = [
  ['subscriptions', (signal: AbortSignal) => networkSubscriptionAdminService.list(request, signal)],
  ['subscription plans', (signal: AbortSignal) => networkSubscriptionAdminService.listPlans(signal)],
  ['membership plans', (signal: AbortSignal) => userMembershipAdminService.listPlans(request, signal)],
  ['plan options', (signal: AbortSignal) => userMembershipAdminService.getPlanOptions(signal)],
  ['user search', (signal: AbortSignal) => userMembershipAdminService.searchUsers('member', signal)],
  ['memberships', (signal: AbortSignal) => userMembershipAdminService.listMemberships(request, signal)],
  ['platform member types', (signal: AbortSignal) => memberTypeAdminService.list('platform', request, signal)],
  ['network member types', (signal: AbortSignal) => memberTypeAdminService.list('network', request, signal)],
] as const;

for (const [name, read] of reads) {
  test(`${name} cancellation reaches the canonical fetch transport`, async (t) => {
    const caller = new AbortController();
    let transportSignal: AbortSignal | null = null;
    let entered!: () => void;
    const ready = new Promise<void>((resolve) => { entered = resolve; });
    t.mock.method(globalThis, 'fetch', async (_input: unknown, options?: RequestInit) => {
      transportSignal = options?.signal ?? null;
      assert.ok(transportSignal);
      assert.equal(options?.credentials, 'include');
      entered();
      return new Promise<Response>((_resolve, reject) => {
        transportSignal!.addEventListener('abort', () => reject(transportSignal!.reason), { once: true });
      });
    });
    const pending = read(caller.signal);
    const rejected = assert.rejects(pending, (error: unknown) =>
      error instanceof Error && 'code' in error && error.code === 'request_cancelled');
    await ready;
    caller.abort();
    await rejected;
    assert.equal(transportSignal!.aborted, true);
  });
}
