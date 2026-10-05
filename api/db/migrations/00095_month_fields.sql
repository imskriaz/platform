-- +migrate Up
ALTER TABLE fields DROP CONSTRAINT fields_field_type_check;
ALTER TABLE fields ADD CONSTRAINT fields_field_type_check CHECK (field_type IN (
    'text', 'textarea', 'email', 'phone', 'url', 'password', 'number', 'date',
    'month', 'datetime', 'select', 'radio', 'checkbox', 'toggle', 'file', 'hidden'
));

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00095_month_fields is irreversible while month definitions exist';
END $$;
