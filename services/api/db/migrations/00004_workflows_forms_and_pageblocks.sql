-- +goose Up
-- Migration for Workflows, Forms, and Page Blocks

-- 1. form_submission
CREATE TABLE form_submission (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    form_post_id UUID NOT NULL REFERENCES post(entity_id),
    submitter_user_id UUID REFERENCES app_user(entity_id),
    status VARCHAR(30) NOT NULL DEFAULT 'submitted', -- submitted, under_review, approved, rejected
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE form_submission ENABLE ROW LEVEL SECURITY;
CREATE POLICY form_sub_isolation ON form_submission FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 2. page_block
CREATE TABLE page_block (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    parent_block_id UUID REFERENCES page_block(id) ON DELETE CASCADE,
    subject_entity_id UUID NOT NULL REFERENCES entity(id) ON DELETE CASCADE, -- post, site, or page entity
    block_type VARCHAR(100) NOT NULL, -- hero, text, grid, form, gallery, custom
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE page_block ENABLE ROW LEVEL SECURITY;
CREATE POLICY page_block_isolation ON page_block FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 3. workflow_def
CREATE TABLE workflow_def (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    workflow_key VARCHAR(100) NOT NULL,
    name VARCHAR(160) NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT wf_def_key_unique UNIQUE (network_id, workflow_key)
);

ALTER TABLE workflow_def ENABLE ROW LEVEL SECURITY;
CREATE POLICY wf_def_isolation ON workflow_def FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 4. workflow_state
CREATE TABLE workflow_state (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_def_id UUID NOT NULL REFERENCES workflow_def(id) ON DELETE CASCADE,
    state_key VARCHAR(100) NOT NULL,
    name VARCHAR(160) NOT NULL,
    is_initial BOOLEAN NOT NULL DEFAULT FALSE,
    is_terminal BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT wf_state_key_unique UNIQUE (workflow_def_id, state_key)
);

-- 5. workflow_transition
CREATE TABLE workflow_transition (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_def_id UUID NOT NULL REFERENCES workflow_def(id) ON DELETE CASCADE,
    from_state_id UUID NOT NULL REFERENCES workflow_state(id),
    to_state_id UUID NOT NULL REFERENCES workflow_state(id),
    transition_key VARCHAR(100) NOT NULL,
    name VARCHAR(160) NOT NULL,
    action_key VARCHAR(100), -- allowlisted action handler
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. workflow_instance
CREATE TABLE workflow_instance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    workflow_def_id UUID NOT NULL REFERENCES workflow_def(id),
    subject_entity_id UUID NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
    current_state_id UUID NOT NULL REFERENCES workflow_state(id),
    status VARCHAR(30) NOT NULL DEFAULT 'active', -- active, completed, cancelled, failed
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE workflow_instance ENABLE ROW LEVEL SECURITY;
CREATE POLICY wf_instance_isolation ON workflow_instance FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- +goose Down
DROP TABLE IF EXISTS workflow_instance CASCADE;
DROP TABLE IF EXISTS workflow_transition CASCADE;
DROP TABLE IF EXISTS workflow_state CASCADE;
DROP TABLE IF EXISTS workflow_def CASCADE;
DROP TABLE IF EXISTS page_block CASCADE;
DROP TABLE IF EXISTS form_submission CASCADE;
