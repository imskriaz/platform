-- +migrate Up
-- Membership authority uses the canonical protected role key. The previous
-- value, administrator, was a second vocabulary for Network Admin and is
-- intentionally removed by this clean development cutover.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conrelid = 'user_data'::REGCLASS
          AND conname = 'user_data_role_check'
          AND contype = 'c'
    ) THEN
        RAISE EXCEPTION 'expected user_data_role_check before the Network Admin cutover';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM user_data
        WHERE record_type = 'membership'
          AND role NOT IN ('member', 'administrator', 'network_admin')
    ) THEN
        RAISE EXCEPTION 'unsupported membership role exists before the Network Admin cutover';
    END IF;
END $$;

ALTER TABLE user_data
    DROP CONSTRAINT user_data_role_check;

UPDATE user_data
SET role = 'network_admin',
    updated_at = NOW()
WHERE record_type = 'membership'
  AND role = 'administrator';

ALTER TABLE user_data
    ADD CONSTRAINT user_data_role_check
    CHECK (role IN ('member', 'network_admin'));

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00005_network_admin_role is an irreversible canonical vocabulary cutover';
END $$;
