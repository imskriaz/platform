-- +migrate Up
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM role_capabilities AS legacy
        JOIN role_capabilities AS current
          ON current.role_id = legacy.role_id
         AND current.capability_action = legacy.capability_action
         AND current.capability_key = CASE legacy.capability_key
             WHEN 'core.profile' THEN 'profile.profiles'
             WHEN 'core.member-types' THEN 'profile.types'
         END
        WHERE legacy.capability_key IN ('core.profile', 'core.member-types')
          AND current.effect IS DISTINCT FROM legacy.effect
    ) THEN
        RAISE EXCEPTION 'Profile capability cutover found conflicting legacy and Plugin policy';
    END IF;
END $$;

DELETE FROM role_capabilities AS current
USING role_capabilities AS legacy
WHERE legacy.capability_key IN ('core.profile', 'core.member-types')
  AND current.role_id = legacy.role_id
  AND current.capability_action = legacy.capability_action
  AND current.effect = legacy.effect
  AND current.capability_key = CASE legacy.capability_key
      WHEN 'core.profile' THEN 'profile.profiles'
      WHEN 'core.member-types' THEN 'profile.types'
  END;

UPDATE role_capabilities
SET capability_key = CASE capability_key
    WHEN 'core.profile' THEN 'profile.profiles'
    WHEN 'core.member-types' THEN 'profile.types'
END
WHERE capability_key IN ('core.profile', 'core.member-types');

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00033_profile_capability_cutover is an irreversible Plugin boundary';
END $$;
