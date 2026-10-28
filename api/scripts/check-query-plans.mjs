import pg from 'pg';
import { submissionSummaries } from '@platform/forms/server/submission-summaries';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required.');
const platformURL = process.env.PLATFORM_URL;
if (!platformURL) throw new Error('PLATFORM_URL is required for the query-plan authority check.');

const checks = [
  {
    name: 'canonical tenant resolution',
    sql: `SELECT url,origin,path_prefix,network_id,site_id FROM active_site_resolution WHERE origin=$1 ORDER BY LENGTH(path_prefix) DESC LIMIT 16`,
    values: [platformURL],
  },
  {
    name: 'local alias tenant resolution',
    sql: `SELECT url,origin,path_prefix,network_id,site_id FROM active_site_resolution WHERE origin=$1 ORDER BY LENGTH(path_prefix) DESC LIMIT 16`,
    values: ['http://localhost:3000'],
  },
  {
    name: 'published post list',
    sql: `SELECT id FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND status='published' ORDER BY COALESCE(published_at,created_at) DESC,id DESC LIMIT 50`,
    values: ['3', '31'],
  },
  {
    name: 'Site Form list',
    sql: `SELECT id,name,status FROM form WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT ORDER BY id DESC LIMIT 100`,
    values: ['3', '31'],
  },
  {
    name: 'published Form lookup',
    sql: `SELECT id,field_group_id FROM form WHERE id=$3::BIGINT AND network_id=$1::BIGINT AND site_id=$2::BIGINT AND status='published' LIMIT 1`,
    values: ['3', '31', '1'],
  },
  {
    name: 'Form submission list',
    sql: `SELECT * FROM (${submissionSummaries()}) AS submissions ORDER BY submitted_at DESC,submission_key DESC LIMIT 100`,
    values: ['3', '31', '1'],
  },
  {
    name: 'Form creation command recovery',
    sql: `SELECT command_action,request_fingerprint,destination_form_id::TEXT FROM form_creation_command WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND command_key=$3::UUID AND requester_user_id=$4::BIGINT`,
    values: ['3','31','00000000-0000-7000-8000-000000000001','1'],
  },
  {
    name: 'Network membership list',
    sql: `SELECT membership.id FROM user_data membership JOIN users account ON account.id=membership.user_id WHERE membership.network_id=$1::BIGINT AND membership.record_type='membership' AND membership.status='active' ORDER BY account.display_name,account.id LIMIT 200`,
    values: ['3'],
  },
  {
    name: 'Profile member directory search',
    sql: `WITH visible AS MATERIALIZED (SELECT account.id,account.display_name,membership.member_slug FROM effective_network_memberships($1::BIGINT) membership JOIN users account ON account.id=membership.user_id WHERE membership.membership_status='active' AND account.status='active' AND ($4::TEXT='' OR LOWER(account.display_name) LIKE $4 || '%' ESCAPE '\\' OR LOWER(membership.member_slug) LIKE $4 || '%' ESCAPE '\\')), total AS (SELECT COUNT(*) FROM visible), page AS (SELECT id,display_name,member_slug FROM visible ORDER BY display_name,id LIMIT $2 OFFSET $3) SELECT page.id,total.count FROM total LEFT JOIN page ON TRUE`,
    values: ['3', 24, 0, ''],
  },
  {
    name: 'scoped role assignment',
    sql: `SELECT role_id FROM role_assignments WHERE user_id=$1::BIGINT AND network_id=$2::BIGINT AND (scope_type='network' OR site_id=$3::BIGINT) ORDER BY CASE scope_type WHEN 'site' THEN 0 ELSE 1 END LIMIT 1`,
    values: ['1', '3', '31'],
  },
  {
    name: 'recipient notification inbox',
    sql: `SELECT id,title,status,updated_at FROM notifications WHERE network_id=$1::BIGINT AND recipient_user_id=$2::BIGINT AND (site_id IS NULL OR site_id=$3::BIGINT) AND status<>'archived' AND id<$4::BIGINT ORDER BY id DESC LIMIT 21`,
    values: ['1', '112', '11', '9223372036854775807'],
  },
  {
    name: 'recipient notification unread summary',
    sql: `SELECT id FROM notifications WHERE network_id=$1::BIGINT AND recipient_user_id=$2::BIGINT AND (site_id IS NULL OR site_id=$3::BIGINT) AND status='unread' ORDER BY id DESC LIMIT 101`,
    values: ['1', '112', '11'],
  },
];

function planNodes(plan, output = []) {
  output.push(plan);
  for (const child of plan.Plans ?? []) planNodes(child, output);
  return output;
}

const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 15_000 });
await client.connect();
try {
  await client.query('BEGIN READ ONLY');
  // Query plans must be measured under the least-privilege runtime role, so
  // the gate exercises the same grants and RLS policies as the application.
  await client.query('SET LOCAL ROLE app_runtime');
  await client.query(`
    SELECT set_config('app.network_id','3',true),
           set_config('app.site_id','31',true),
           set_config('app.user_id','1',true),
           set_config('app.is_platform_admin','true',true),
           set_config('app.is_network_admin','true',true),
           set_config('app.is_site_admin','true',true)`);
  for (const check of checks) {
    const result = await client.query(`EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${check.sql}`, check.values);
    const report = result.rows[0]?.['QUERY PLAN']?.[0];
    if (!report?.Plan) throw new Error(`${check.name} did not return a PostgreSQL plan.`);
    const nodes = planNodes(report.Plan);
    const diskSort = nodes.find((node) => node['Sort Space Type'] === 'Disk');
    const excessiveScan = nodes.find((node) => node['Node Type'] === 'Seq Scan' && Number(node['Actual Rows'] ?? 0) > 1_000);
    if (diskSort) throw new Error(`${check.name} spilled a sort to disk.`);
    if (excessiveScan) throw new Error(`${check.name} performed an unexplained sequential scan over more than 1,000 rows.`);
    if (Number(report['Execution Time']) > 250) throw new Error(`${check.name} exceeded the 250 ms development plan budget.`);
    console.log(`${check.name}: ${Number(report['Execution Time']).toFixed(3)} ms; ${nodes.map((node) => node['Node Type']).join(' > ')}`);
  }
  await client.query('ROLLBACK');
} catch (error) {
  await client.query('ROLLBACK').catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
