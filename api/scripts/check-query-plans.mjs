import pg from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error('DATABASE_URL is required.');

const checks = [
  {
    name: 'tenant resolution',
    sql: `SELECT url,origin,path_prefix,network_id,site_id FROM active_site_resolution WHERE origin=$1 ORDER BY LENGTH(path_prefix) DESC LIMIT 16`,
    values: ['http://alumnicommons.localhost:3000'],
  },
  {
    name: 'published post list',
    sql: `SELECT id FROM post WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND status='published' ORDER BY COALESCE(published_at,created_at) DESC,id DESC LIMIT 50`,
    values: ['3', '31'],
  },
  {
    name: 'Network membership list',
    sql: `SELECT membership.id FROM user_data membership JOIN users account ON account.id=membership.user_id WHERE membership.network_id=$1::BIGINT AND membership.record_type='membership' AND membership.status='active' ORDER BY account.display_name,account.id LIMIT 200`,
    values: ['3'],
  },
  {
    name: 'scoped role assignment',
    sql: `SELECT role_id FROM role_assignments WHERE user_id=$1::BIGINT AND network_id=$2::BIGINT AND (scope_type='network' OR site_id=$3::BIGINT) ORDER BY CASE scope_type WHEN 'site' THEN 0 ELSE 1 END LIMIT 1`,
    values: ['1', '3', '31'],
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
