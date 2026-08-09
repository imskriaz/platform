-- +goose Up
-- A Network's primary Site is the sole product-surface authority. Hostnames
-- resolve Sites; they never imply member or website behavior.
ALTER TABLE network
    ADD COLUMN primary_site_id BIGINT,
    ADD CONSTRAINT network_primary_site_same_network_fk
        FOREIGN KEY (entity_id, primary_site_id)
        REFERENCES site(network_id, entity_id);

CREATE OR REPLACE VIEW active_site_domain_resolution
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

-- +goose Down
DROP VIEW active_site_domain_resolution;

CREATE VIEW active_site_domain_resolution
WITH (security_barrier = true)
AS
SELECT lower(domain.hostname) AS hostname,
       site.network_id::TEXT AS network_id,
       domain.site_id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name
FROM site_domain AS domain
JOIN site AS site ON site.entity_id = domain.site_id
JOIN network AS network ON network.entity_id = site.network_id
WHERE domain.status = 'active'
  AND site.status = 'active'
  AND network.status = 'active';

REVOKE ALL ON active_site_domain_resolution FROM PUBLIC;
GRANT SELECT ON active_site_domain_resolution TO app_runtime;

ALTER TABLE network
    DROP CONSTRAINT network_primary_site_same_network_fk,
    DROP COLUMN primary_site_id;
