import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isNetworkSettingsRevisionConflict,
  networkSettingsChanged,
  networkSettingsInput,
} from './networkSettingsModel.ts';

const saved = {
  network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
};

test('builds a revision-safe Network settings update', () => {
  assert.deepEqual(networkSettingsInput({ ...saved, network_name: ' Network ' }), {
    network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
  });
});

test('does not treat a newer revision alone as an unsaved edit', () => {
  assert.equal(networkSettingsChanged(saved, { ...saved, revision: '9' }), false);
  assert.equal(networkSettingsChanged(saved, { ...saved, locale: 'bn' }), true);
});

test('recognizes only the stable Network settings conflict code', () => {
  assert.equal(isNetworkSettingsRevisionConflict({ code: 'revision_conflict' }), true);
  assert.equal(isNetworkSettingsRevisionConflict({ code: 'conflict' }), false);
  assert.equal(isNetworkSettingsRevisionConflict(undefined), false);
});
