-- +migrate Up
-- Terms keep a stable translation identity across locales. Existing terms are
-- seeded as their own translation group; newly materialized locale copies
-- reuse that group and remain constrained to one row per locale.

CREATE SEQUENCE term_translation_group_id_seq;

ALTER TABLE term ADD COLUMN translation_group_id BIGINT NOT NULL DEFAULT nextval('term_translation_group_id_seq');
UPDATE term SET translation_group_id = origin_term_id;
SET CONSTRAINTS term_origin_fk IMMEDIATE;
SET CONSTRAINTS term_origin_fk DEFERRED;
SELECT setval('term_translation_group_id_seq', GREATEST(COALESCE((SELECT MAX(translation_group_id) FROM term), 1), 1), true);

ALTER TABLE term
    ADD CONSTRAINT term_translation_group_unique
        UNIQUE (network_id, taxonomy, translation_group_id, locale);

CREATE INDEX term_translation_lookup_idx
    ON term (network_id, taxonomy, translation_group_id, locale);

GRANT USAGE, SELECT, UPDATE ON SEQUENCE term_translation_group_id_seq TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00037_term_translation_identity is an irreversible authority cutover';
END $$;
