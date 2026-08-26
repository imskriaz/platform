-- +migrate Up

ALTER TABLE form ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0);
ALTER TABLE form ADD COLUMN IF NOT EXISTS form_type VARCHAR(20)
    CHECK (form_type IN ('form', 'pdf'));
UPDATE form SET form_type = 'form' WHERE form_type IS NULL;
ALTER TABLE form ALTER COLUMN form_type SET NOT NULL;
ALTER TABLE form DROP CONSTRAINT IF EXISTS form_site_slug_unique;
ALTER TABLE form DROP COLUMN IF EXISTS slug;
