-- AlumniCommons site_domain routing (brand=alumnicommons). Idempotent.
-- Real tenant domains are served through Cloudflare (cloudflared tunnel) to the
-- web listener; `localhost` is the local platform-landing fallback.
--   myn.tecnaa.org  -> site 11 (TECNAA member area, network root) primary
--   new.tecnaa.org  -> site 12 (TECNAA public) primary
--   myn.atebd.com   -> site 21 (ATEB member area, network root) primary
--   new.atebd.com   -> site 22 (ATEB public) primary
--   localhost       -> site 31 (local fallback, non-primary)
--   new.alumnicommons.com -> site 31 (platform landing + platform admin) primary
-- Tenancy middleware (internal/tenancy) resolves hostname -> site_domain -> site_id + network_id.
INSERT INTO site_domain (network_id, site_id, hostname, status, is_primary, verified_at) VALUES
  (1, 11, 'myn.tecnaa.org', 'active', true, NOW()),
  (1, 12, 'new.tecnaa.org', 'active', true, NOW()),
  (2, 21, 'myn.atebd.com', 'active', true, NOW()),
  (2, 22, 'new.atebd.com', 'active', true, NOW()),
  (3, 31, 'localhost', 'active', false, NOW()),
  (3, 31, 'new.alumnicommons.com', 'active', true, NOW())
ON CONFLICT (hostname) DO NOTHING;