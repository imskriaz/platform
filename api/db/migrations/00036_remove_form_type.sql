-- +migrate Up

ALTER TABLE form DROP COLUMN IF EXISTS form_type;
