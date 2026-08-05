-- Database Seed Script for AlumniCommons Platform (BIGINT integer-key baseline)
-- Deterministic integer entity ids: networks 1-3, sites 11-13, users 1xx,
-- spaces 2xx, posts 3xx. Subtype rows reference these entity ids.

-- Seed execution is an explicit Platform operation. Phase 1 RLS policies are
-- forced even for the table owner, so the trusted context must be present.
SELECT set_config('app.is_platform_admin', 'true', false);

-- 1. Universal entities
INSERT INTO entity (id, network_id, kind, status) VALUES
-- Networks
(1, NULL, 'network', 'active'),
(2, NULL, 'network', 'active'),
(3, NULL, 'network', 'active'),
-- Sites
(11, 1, 'site', 'active'),
(12, 2, 'site', 'active'),
(13, 3, 'site', 'active'),
-- Global accounts (Network membership is represented separately)
(101, NULL, 'account', 'active'),
(102, NULL, 'account', 'active'),
(103, NULL, 'account', 'active'),
(121, NULL, 'account', 'active'),
(122, NULL, 'account', 'active'),
(131, NULL, 'account', 'active'),
(132, NULL, 'account', 'active'),
-- Spaces (Network 1, 2, 3)
(201, 1, 'space', 'active'),
(202, 1, 'space', 'active'),
(203, 2, 'space', 'active'),
(204, 3, 'space', 'active'),
-- Posts (Network 1, 2, 3)
(301, 1, 'post', 'active'),
(302, 1, 'post', 'active'),
(303, 1, 'post', 'active'),
(304, 2, 'post', 'active'),
(305, 3, 'post', 'active')
ON CONFLICT (id) DO NOTHING;

-- 2. Tenant Networks & Sites
INSERT INTO network (entity_id, name, slug, status) VALUES
(1, 'AlumniCommons Global Professional Network', 'alumnicommons-global', 'active'),
(2, 'Alpha AI Innovations', 'alpha-ai', 'active'),
(3, 'Beta Systems Enterprise', 'beta-systems', 'active')
ON CONFLICT (entity_id) DO NOTHING;

INSERT INTO site (entity_id, network_id, name, slug, status) VALUES
(11, 1, 'AlumniCommons Central Hub', 'main', 'active'),
(12, 2, 'Alpha Research Portal', 'alpha-portal', 'active'),
(13, 3, 'Beta Security Gateway', 'beta-gateway', 'active')
ON CONFLICT (entity_id) DO NOTHING;

-- 3. Type Definitions
INSERT INTO type_def (id, network_id, target_kind, type_key, name) VALUES
(1, 1, 'post', 'article', 'Tech Article'),
(2, 1, 'post', 'event', 'Live Event'),
(3, 1, 'post', 'job', 'Job Listing'),
(4, 2, 'post', 'article', 'AI Bulletin'),
(5, 3, 'post', 'article', 'Compliance Memo')
ON CONFLICT (id) DO NOTHING;

-- 4. Global accounts. Membership below supplies the Network boundary.
INSERT INTO account (entity_id, email, phone, display_name, username, status) VALUES
(101, 'alex.mercer@alumnicommons.io', '+14155550199', 'Alex Mercer', 'alex-mercer', 'active'),
(102, 'sarah.jenkins@techcorp.com', '+14155550188', 'Sarah Jenkins', 'sarah-jenkins', 'active'),
(103, 'david.chen@aistudio.org', '+14155550177', 'David Chen', 'david-chen', 'active'),
(121, 'lead.ai@alpha.localhost', '+14155550166', 'Elena Rostova', 'elena-rostova', 'active'),
(122, 'dev@alpha.localhost', '+14155550155', 'Marcus Vance', 'marcus-vance', 'active'),
(131, 'ciso@beta.localhost', '+14155550144', 'Arthur Pendelton', 'arthur-pendelton', 'active'),
(132, 'infra@beta.localhost', '+14155550133', 'Diana Prince', 'diana-prince', 'active')
ON CONFLICT (entity_id) DO NOTHING;

-- 5. Spaces across multi-tenant partitions
INSERT INTO space (entity_id, network_id, name, slug, space_type, status) VALUES
(201, 1, 'Acme AI Innovations', 'acme-ai', 'organization', 'active'),
(202, 1, 'Go Platform Architecture Guild', 'go-guild', 'group', 'active'),
(203, 2, 'Alpha LLM Reasoning Cluster', 'alpha-llm', 'engineering', 'active'),
(204, 3, 'Beta Cyber Defense Operations', 'beta-secops', 'operations', 'active')
ON CONFLICT (entity_id) DO NOTHING;

-- 6. Dynamic Content Posts across multi-tenant partitions
INSERT INTO post (entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status) VALUES
(301, 1, 11, 1, 'Scaling Modular Monoliths with Go & PostgreSQL RLS', 'scaling-modular-monoliths', 'How we achieved 50,000 req/sec with RLS tenant boundaries and transactional outbox events.', 'published'),
(302, 1, 11, 2, 'Global Developer Summit 2026', 'global-dev-summit-2026', 'Join 5,000+ engineers for keynotes on AI agents, dynamic EAV design, and real-time streaming.', 'published'),
(303, 1, 11, 3, 'Staff Backend Systems Engineer (Go & PostgreSQL)', 'staff-backend-engineer', 'We are looking for a Staff Engineer to lead high-scale database architecture and API design.', 'published'),
(304, 2, 12, 4, 'Alpha Tenant: Autonomous Code Generation Pipeline', 'alpha-autonomous-pipeline', 'Our dynamic agents are executing real-time design validation over PostgreSQL row isolation on Network ID 2.', 'published'),
(305, 3, 13, 5, 'Beta Systems: SOC 2 Type II Compliance Attestation', 'beta-soc2-attestation', 'We have successfully verified zero leakages between multi-tenant boundaries using SET LOCAL RLS parameters on Network ID 3.', 'published')
ON CONFLICT (entity_id) DO NOTHING;

-- 7. Full-Text Search Projections (id auto-generated; subject_entity_id -> post entity ids)
INSERT INTO search_document (network_id, subject_entity_id, entity_kind, title, content_text, tsv_content) VALUES
(1, 301, 'post', 'Scaling Modular Monoliths with Go & PostgreSQL RLS', 'How we achieved 50,000 req/sec with RLS tenant boundaries.', to_tsvector('english', 'Scaling Modular Monoliths with Go & PostgreSQL RLS How we achieved 50,000 req/sec with RLS tenant boundaries.')),
(1, 302, 'post', 'Global Developer Summit 2026', 'Join 5,000+ engineers for keynotes on AI agents and dynamic EAV design.', to_tsvector('english', 'Global Developer Summit 2026 Join 5,000+ engineers for keynotes on AI agents and dynamic EAV design.')),
(1, 303, 'post', 'Staff Backend Systems Engineer (Go & PostgreSQL)', 'We are looking for a Staff Engineer to lead high-scale database architecture.', to_tsvector('english', 'Staff Backend Systems Engineer (Go & PostgreSQL) We are looking for a Staff Engineer to lead high-scale database architecture.'))
ON CONFLICT (subject_entity_id) DO NOTHING;

-- 8. Memberships across multi-tenant networks
INSERT INTO membership (id, network_id, account_id, space_entity_id, member_slug, status) VALUES
(1, 1, 101, 201, 'alex-mercer', 'active'),
(2, 1, 102, 202, 'sarah-jenkins', 'active'),
(3, 1, 103, NULL, 'david-chen', 'active'),
(4, 2, 121, 203, 'elena-rostova', 'active'),
(5, 3, 131, 204, 'arthur-pendelton', 'active')
ON CONFLICT (id) DO NOTHING;

-- 9. Dynamic Schema Definitions and Fields
INSERT INTO schema_def (id, network_id, schema_key, version_no, name, description, context, status, is_system) VALUES
(1, 1, 'article_schema', 1, 'Standard Tech Article Schema', 'Core dynamic attributes for platform content engineering.', 'post', 'active', true),
(2, 2, 'neural_model_schema', 1, 'Alpha Neural Model Evaluation Schema', 'EAV tracking for parameter counts and inference benchmarks.', 'post', 'active', false),
(10, NULL, 'member_profile', 1, 'Protected Member Profile', 'Platform-owned profile fields inherited by every Network.', 'profile', 'active', true),
(11, 1, 'member_profile_extension', 1, 'AlumniCommons Global Profile Extension', 'Network presentation and custom-field layer.', 'profile', 'active', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO field_def (id, schema_def_id, field_key, label, field_type, is_required, is_searchable, sort_order) VALUES
(1, 1, 'reading_time_minutes', 'Estimated Reading Time (Min)', 'number', true, true, 1),
(2, 1, 'primary_topic', 'Primary Engineering Domain', 'text', true, true, 2),
(3, 2, 'parameter_count_billions', 'Model Parameters (B)', 'number', true, true, 1),
(4, 2, 'benchmark_mmlu_score', 'MMLU Benchmark Accuracy', 'number', false, true, 2),
(10, 10, 'display_name', 'Display name', 'text', true, true, 1),
(11, 10, 'about', 'About', 'long_text', false, true, 2),
(12, 11, 'graduation_year', 'Graduation year', 'integer', false, true, 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO profile_section_def
    (id, schema_def_id, section_key, label, sort_order, is_system, allow_network_hide)
VALUES
(1, 10, 'header', 'Profile header', 1, true, false),
(2, 10, 'about', 'About', 2, true, true),
(3, 11, 'alumni', 'Alumni details', 1, false, true)
ON CONFLICT (id) DO NOTHING;

UPDATE field_def SET profile_section_id = 1 WHERE id = 10;
UPDATE field_def SET profile_section_id = 2 WHERE id = 11;
UPDATE field_def SET profile_section_id = 3 WHERE id = 12;

INSERT INTO profile_schema_binding
    (id, scope_type, network_id, schema_def_id, inherits_binding_id, status, published_at)
VALUES
(1, 'platform', NULL, 10, NULL, 'active', NOW()),
(2, 'network', 1, 11, 1, 'active', NOW())
ON CONFLICT (id) DO NOTHING;

-- 10. Page Builder Blocks (subject_entity_id -> site entity ids 11/12/13)
INSERT INTO page_block (id, network_id, subject_entity_id, block_type, sort_order) VALUES
(1, 1, 11, 'HeroBanner', 1),
(2, 1, 11, 'ArticleGrid', 2),
(3, 2, 12, 'NeuralMetricsDashboard', 1),
(4, 3, 13, 'SecurityAttestationViewer', 1)
ON CONFLICT (id) DO NOTHING;

-- Bump identity sequences past explicit seed ids so runtime auto-generated
-- rows (new users/spaces/posts/domains) don't collide with seeded ids.
SELECT setval(pg_get_serial_sequence('entity','id'), (SELECT MAX(id) FROM entity));
SELECT setval(pg_get_serial_sequence('type_def','id'), (SELECT MAX(id) FROM type_def));
SELECT setval(pg_get_serial_sequence('schema_def','id'), (SELECT MAX(id) FROM schema_def));
SELECT setval(pg_get_serial_sequence('field_def','id'), (SELECT MAX(id) FROM field_def));
SELECT setval(pg_get_serial_sequence('membership','id'), (SELECT MAX(id) FROM membership));
SELECT setval(pg_get_serial_sequence('page_block','id'), (SELECT MAX(id) FROM page_block));
