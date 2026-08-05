-- AlumniCommons local-dev site_domain routing (brand=alumnicommons).
-- Maps sample hostnames -> seeded sites (integer site ids; see seed.sql). Idempotent.
--   site1.net1.localhost -> site 11 (net1/site1) primary
--   localhost           -> site 11 (net1/site1)
--   alpha.localhost     -> site 12 (net2/site2) primary
--   beta.localhost      -> site 13 (net3/site3) primary
-- Tenancy middleware (internal/tenancy) resolves hostname -> site_domain -> site_id + network_id.
INSERT INTO site_domain (site_id, hostname, status, is_primary, verified_at) VALUES
  (11, 'site1.net1.localhost', 'active', true,  NOW()),
  (11, 'localhost',            'active', false, NOW()),
  (12, 'alpha.localhost',      'active', true,  NOW()),
  (13, 'beta.localhost',       'active', true,  NOW())
ON CONFLICT (hostname) DO NOTHING;