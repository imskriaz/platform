-- +goose Up
-- Migration for Identity, Auth, Spaces, Memberships and RBAC

-- 1. app_user
CREATE TABLE app_user (
    entity_id UUID PRIMARY KEY REFERENCES entity(id),
    email VARCHAR(255) UNIQUE,
    phone VARCHAR(50) UNIQUE,
    display_name VARCHAR(160) NOT NULL,
    avatar_asset_id UUID,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. user_identity
CREATE TABLE user_identity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_entity_id UUID NOT NULL REFERENCES app_user(entity_id) ON DELETE CASCADE,
    identity_type VARCHAR(40) NOT NULL, -- email, phone, whatsapp, passkey
    identifier VARCHAR(255) NOT NULL,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_identity_type_ident_unique UNIQUE (identity_type, identifier)
);

-- 3. auth_challenge
CREATE TABLE auth_challenge (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_identity_id UUID REFERENCES user_identity(id) ON DELETE CASCADE,
    challenge_type VARCHAR(40) NOT NULL, -- otp, magic_link
    code_hash VARCHAR(255) NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. auth_session
CREATE TABLE auth_session (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_entity_id UUID NOT NULL REFERENCES app_user(entity_id) ON DELETE CASCADE,
    network_id UUID NOT NULL REFERENCES entity(id),
    ip_address VARCHAR(45),
    user_agent TEXT,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE auth_session ENABLE ROW LEVEL SECURITY;
CREATE POLICY auth_session_isolation ON auth_session FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 5. refresh_token
CREATE TABLE refresh_token (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES auth_session(id) ON DELETE CASCADE,
    family_id UUID NOT NULL,
    token_hash VARCHAR(255) NOT NULL,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. space (Organizations, Communities, Groups)
CREATE TABLE space (
    entity_id UUID PRIMARY KEY REFERENCES entity(id),
    network_id UUID NOT NULL REFERENCES entity(id),
    parent_space_id UUID REFERENCES space(entity_id),
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    space_type VARCHAR(40) NOT NULL DEFAULT 'organization', -- organization, group, team, cohort
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT space_network_slug_unique UNIQUE (network_id, slug)
);

ALTER TABLE space ENABLE ROW LEVEL SECURITY;
CREATE POLICY space_isolation ON space FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 7. membership
CREATE TABLE membership (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    user_entity_id UUID NOT NULL REFERENCES app_user(entity_id) ON DELETE CASCADE,
    space_entity_id UUID REFERENCES space(entity_id) ON DELETE CASCADE,
    status VARCHAR(30) NOT NULL DEFAULT 'active', -- active, pending, suspended, invited
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT membership_user_space_unique UNIQUE (network_id, user_entity_id, space_entity_id)
);

ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
CREATE POLICY membership_isolation ON membership FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 8. role
CREATE TABLE role (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    space_entity_id UUID REFERENCES space(entity_id) ON DELETE CASCADE,
    role_key VARCHAR(100) NOT NULL,
    name VARCHAR(160) NOT NULL,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT role_network_space_key_unique UNIQUE (network_id, space_entity_id, role_key)
);

ALTER TABLE role ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_isolation ON role FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 9. role_permission
CREATE TABLE role_permission (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES role(id) ON DELETE CASCADE,
    permission_key VARCHAR(120) NOT NULL,
    is_grant BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT role_perm_unique UNIQUE (role_id, permission_key)
);

-- 10. role_assignment
CREATE TABLE role_assignment (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    membership_id UUID NOT NULL REFERENCES membership(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES role(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    CONSTRAINT role_assignment_unique UNIQUE (membership_id, role_id)
);

ALTER TABLE role_assignment ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_assignment_isolation ON role_assignment FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- +goose Down
DROP TABLE IF EXISTS role_assignment CASCADE;
DROP TABLE IF EXISTS role_permission CASCADE;
DROP TABLE IF EXISTS role CASCADE;
DROP TABLE IF EXISTS membership CASCADE;
DROP TABLE IF EXISTS space CASCADE;
DROP TABLE IF EXISTS refresh_token CASCADE;
DROP TABLE IF EXISTS auth_session CASCADE;
DROP TABLE IF EXISTS auth_challenge CASCADE;
DROP TABLE IF EXISTS user_identity CASCADE;
DROP TABLE IF EXISTS app_user CASCADE;
