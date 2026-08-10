-- +goose Up
-- WordPress Multisite identifies a Site by the pair (domain, path). Keep the
-- editable address as one UI value while storing both queryable routing parts.
DROP VIEW active_site_domain_resolution;

ALTER TABLE site_domain
    ADD COLUMN path_prefix VARCHAR(2048) NOT NULL DEFAULT '/',
    ADD CONSTRAINT site_domain_path_normalized CHECK (
        path_prefix LIKE '/%'
        AND path_prefix NOT LIKE '%//%'
        AND path_prefix NOT LIKE '%?%'
        AND path_prefix NOT LIKE '%#%'
        AND (path_prefix = '/' OR path_prefix NOT LIKE '%/')
    );

DROP INDEX site_domain_hostname_normalized_unique;
CREATE UNIQUE INDEX site_domain_address_normalized_unique
    ON site_domain (LOWER(hostname), path_prefix);

CREATE VIEW active_site_domain_resolution
WITH (security_barrier = true)
AS
SELECT lower(domain.hostname) AS hostname,
       domain.path_prefix,
       site.network_id::TEXT AS network_id,
       domain.site_id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name,
       CASE
           WHEN network.primary_site_id = site.entity_id THEN 'member'
           ELSE 'website'
       END AS site_surface
FROM site_domain AS domain
JOIN site AS site ON site.entity_id = domain.site_id
JOIN network AS network ON network.entity_id = site.network_id
WHERE domain.status = 'active'
  AND site.status = 'active'
  AND network.status = 'active';

REVOKE ALL ON active_site_domain_resolution FROM PUBLIC;
GRANT SELECT ON active_site_domain_resolution TO app_runtime;

-- +goose Down
DROP VIEW active_site_domain_resolution;

DROP INDEX site_domain_address_normalized_unique;
ALTER TABLE site_domain
    DROP CONSTRAINT site_domain_path_normalized,
    DROP COLUMN path_prefix;
CREATE UNIQUE INDEX site_domain_hostname_normalized_unique
    ON site_domain (LOWER(hostname));

CREATE VIEW active_site_domain_resolution
WITH (security_barrier = true)
AS
SELECT lower(domain.hostname) AS hostname,
       site.network_id::TEXT AS network_id,
       domain.site_id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name,
       CASE
           WHEN network.primary_site_id = site.entity_id THEN 'member'
           ELSE 'website'
       END AS site_surface
FROM site_domain AS domain
JOIN site AS site ON site.entity_id = domain.site_id
JOIN network AS network ON network.entity_id = site.network_id
WHERE domain.status = 'active'
  AND site.status = 'active'
  AND network.status = 'active';

REVOKE ALL ON active_site_domain_resolution FROM PUBLIC;
GRANT SELECT ON active_site_domain_resolution TO app_runtime;
