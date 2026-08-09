-- +goose Up
-- Tenant resolution normalizes request hosts to lowercase. Make that same
-- expression the uniqueness and lookup authority so case variants cannot map
-- one hostname to multiple Sites and the resolver uses an index.
ALTER TABLE site_domain
    DROP CONSTRAINT site_domain_hostname_key;

CREATE UNIQUE INDEX site_domain_hostname_normalized_unique
    ON site_domain (LOWER(hostname));

-- +goose Down
DROP INDEX site_domain_hostname_normalized_unique;

ALTER TABLE site_domain
    ADD CONSTRAINT site_domain_hostname_key UNIQUE (hostname);
