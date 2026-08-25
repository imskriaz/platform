export interface ProfileActivation {
  assertActive(scope: ProfileActivationScope): Promise<void>;
}

export type ProfileActivationScope =
  | { scopeType: 'platform' }
  | { scopeType: 'network'; networkId: string };
