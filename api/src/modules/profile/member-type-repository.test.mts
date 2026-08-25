import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('./member-type-repository.ts', import.meta.url), 'utf8');

test('definition lists use the authorized keyed assignment counter without correlated corpus scans', () => {
  assert.match(source, /member_type_assignment_count\(member_types\.id\)/u);
  assert.match(source, /assignment_counts AS \([\s\S]*effective_network_memberships/u);
  assert.doesNotMatch(
    source,
    /SELECT COUNT\(\*\)::TEXT FROM user_data AS membership/u,
  );
});

test('effective listing resolves and counts one bounded final snapshot', () => {
  assert.match(source, /DISTINCT ON \(candidate\.member_type_key\)/u);
  assert.match(source, /WHERE effective\.definition_state = 'defined'[\s\S]*LIMIT 1001/u);
  assert.doesNotMatch(source, /listLineage/u);
});

test('assignment materializes an exact child directive from the effective active membership', () => {
  assert.match(source, /INSERT INTO user_data[\s\S]*effective_network_membership\(\$1::BIGINT, \$2::BIGINT\)/u);
  assert.match(source, /ON CONFLICT \(network_id, membership_user_id\)/u);
  assert.match(source, /WHERE user_data\.record_type = 'membership'[\s\S]*user_data\.status = 'active'/u);
});
