import assert from 'node:assert/strict';
import test from 'node:test';
import { extensionMarketplaceRelease } from './extensionMarketplace.ts';

test('beta channels choose the newest eligible stable or prerelease version', () => {
  assert.deepEqual(extensionMarketplaceRelease({ stable_version: '2.0.0', stable_release_id: '2', beta_version: '1.9.0-beta.2', beta_release_id: '1' }, 'beta'), { version: '2.0.0', releaseId: '2' });
  assert.deepEqual(extensionMarketplaceRelease({ stable_version: '2.0.0', stable_release_id: '2', beta_version: '2.1.0-beta.1', beta_release_id: '3' }, 'beta'), { version: '2.1.0-beta.1', releaseId: '3' });
  assert.deepEqual(extensionMarketplaceRelease({ stable_version: '2.0.0', stable_release_id: '2', beta_version: '2.1.0-beta.1', beta_release_id: '3' }, 'stable'), { version: '2.0.0', releaseId: '2' });
});

test('ignores incomplete or malformed release channel data', () => {
  assert.equal(extensionMarketplaceRelease({ stable_version: 'latest', stable_release_id: '2' }, 'stable'), undefined);
  assert.equal(extensionMarketplaceRelease({ stable_version: '2.0.0', stable_release_id: null }, 'stable'), undefined);
  assert.equal(extensionMarketplaceRelease({ stable_version: '2.0.0', stable_release_id: '9223372036854775808' }, 'stable'), undefined);
});
