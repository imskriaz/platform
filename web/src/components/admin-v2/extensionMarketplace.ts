import { newestExtensionRelease, validExtensionVersion, type ExtensionUpdateChannel } from '@platform/extensions';

type ReleaseChannels = Readonly<{
  stable_version?: string | null;
  stable_release_id?: string | null;
  beta_version?: string | null;
  beta_release_id?: string | null;
}>;

export function extensionMarketplaceRelease(
  item: ReleaseChannels,
  channel: ExtensionUpdateChannel,
): Readonly<{ version: string; releaseId: string }> | undefined {
  const releases = [release(item.stable_version, item.stable_release_id)];
  if (channel === 'beta') releases.push(release(item.beta_version, item.beta_release_id));
  return newestExtensionRelease(releases);
}

function release(version: unknown, releaseId: unknown): Readonly<{ version: string; releaseId: string }> | undefined {
  return validExtensionVersion(version) && validReleaseId(releaseId)
    ? { version, releaseId }
    : undefined;
}

function validReleaseId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/u.test(value) && BigInt(value) <= BigInt('9223372036854775807');
}
