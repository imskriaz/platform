import assert from 'node:assert/strict';
import test from 'node:test';
import type { MarketplaceArtifactStore } from '@alumnicommons/marketplace-client';
import { MarketplaceService } from './service.ts';
import type { MarketplaceRepository } from './types.ts';

test('download lookup returns a storage descriptor without reading the artifact into memory', async () => {
  const release = {
    release_id: '7',
    package_id: '4',
    package_key: 'member-directory',
    package_type: 'module' as const,
    version: '1.2.3',
    artifact_object_key: `ab/${'1'.repeat(62)}`,
    artifact_sha256: 'a'.repeat(64),
    manifest: {
      key: 'member-directory',
      type: 'module' as const,
      name: 'Member Directory',
      summary: 'A member directory.',
      version: '1.2.3',
      hostApi: 1,
      allowedScopes: ['network'] as const,
      dependencies: [],
      serverEntry: 'server.mjs',
    },
  };
  let requestedReleaseId: string | undefined;
  const repository = {
    public_release: async (_slug: string, releaseId?: string) => {
      requestedReleaseId = releaseId;
      return release;
    },
  } as unknown as MarketplaceRepository;
  const artifacts = {
    read: async () => {
      throw new Error('download lookup must not buffer an artifact');
    },
  } as unknown as MarketplaceArtifactStore;
  const service = new MarketplaceService(repository, artifacts, {
    can_submit: async () => false,
    can_manage: async () => false,
  });

  assert.deepEqual(await service.publicDownload('member-directory'), {
    filename: 'member-directory-1.2.3.zip',
    object_key: release.artifact_object_key,
  });
  assert.deepEqual(await service.publicReleaseDownload('member-directory', '7'), {
    filename: 'member-directory-1.2.3.zip',
    object_key: release.artifact_object_key,
  });
  assert.equal(requestedReleaseId, '7');
});
