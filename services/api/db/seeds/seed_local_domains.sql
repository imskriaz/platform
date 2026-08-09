-- AlumniCommons site_domain routing (brand=alumnicommons). Idempotent.
-- Real tenant domains are served through Cloudflare (cloudflared tunnel) to the
-- web listener; `localhost` is the local platform-landing fallback.
-- Canonical hostnames map to Sites only. Product surface comes exclusively
-- from network.primary_site_id; hostname words and site_domain.is_primary do
-- not select member/website behavior.
--   myn.tecnaa.org  -> site 11, canonical hostname
--   new.tecnaa.org  -> site 12, canonical hostname
--   myn.atebd.com   -> site 21, canonical hostname
--   new.atebd.com   -> site 22, canonical hostname
--   localhost       -> site 31 (local fallback, non-primary)
--   new.alumnicommons.com -> site 31 (platform landing + platform admin) primary
--   site-11.alumnicommons.localhost -> site 11 (neutral local browser alias)
--   site-12.alumnicommons.localhost -> site 12 (neutral local browser alias)
-- Tenancy middleware (internal/tenancy) resolves hostname -> site_domain -> site_id + network_id.
INSERT INTO site_domain (network_id, site_id, hostname, status, is_primary, verified_at) VALUES
  (1, 11, 'myn.tecnaa.org', 'active', true, NOW()),
  (1, 12, 'new.tecnaa.org', 'active', true, NOW()),
  (2, 21, 'myn.atebd.com', 'active', true, NOW()),
  (2, 22, 'new.atebd.com', 'active', true, NOW()),
  (3, 31, 'localhost', 'active', false, NOW()),
  (3, 31, 'new.alumnicommons.com', 'active', true, NOW()),
  (1, 11, 'site-11.alumnicommons.localhost', 'active', false, NOW()),
  (1, 12, 'site-12.alumnicommons.localhost', 'active', false, NOW())
ON CONFLICT DO NOTHING;
