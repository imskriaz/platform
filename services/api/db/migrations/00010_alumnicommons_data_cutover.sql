-- +goose Up
-- Clean branding cutover. Do not retain or restore the replaced namespace.
UPDATE network
SET name = 'AlumniCommons Global Professional Network',
    slug = 'alumnicommons-global',
    updated_at = NOW()
WHERE entity_id = 1
  AND (name ILIKE '%nexus%' OR slug ILIKE '%nexus%');

UPDATE site
SET name = 'AlumniCommons Central Hub',
    updated_at = NOW()
WHERE entity_id = 11
  AND name ILIKE '%nexus%';

UPDATE account
SET email = regexp_replace(email, '@nexus\.io$', '@alumnicommons.io', 'i'),
    updated_at = NOW()
WHERE email ~* '@nexus\.io$';

UPDATE user_identity
SET identifier = regexp_replace(identifier, '@nexus\.io$', '@alumnicommons.io', 'i')
WHERE identity_type = 'email'
  AND identifier ~* '@nexus\.io$';

-- +goose Down
-- Intentionally forward-only: restoring the retired namespace is prohibited.
SELECT 1;

