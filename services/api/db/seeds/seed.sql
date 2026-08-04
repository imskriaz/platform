-- Database Seed Script for Nexus Platform (Multi-Tenant DBML-Compliant Baseline)

-- 1. Create Universal Entities for Networks 1, 2, and 3
INSERT INTO entity (id, network_id, kind, status) VALUES
-- Networks
('00000000-0000-0000-0000-000000000001', NULL, 'network', 'active'),
('00000000-0000-0000-0000-000000000002', NULL, 'network', 'active'),
('00000000-0000-0000-0000-000000000003', NULL, 'network', 'active'),
-- Sites
('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', 'site', 'active'),
('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000002', 'site', 'active'),
('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000003', 'site', 'active'),
-- Users (Network 1)
('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000001', 'user', 'active'),
('11111111-1111-1111-1111-111111111112', '00000000-0000-0000-0000-000000000001', 'user', 'active'),
('11111111-1111-1111-1111-111111111113', '00000000-0000-0000-0000-000000000001', 'user', 'active'),
-- Users (Network 2)
('11111111-1111-1111-1111-111111111121', '00000000-0000-0000-0000-000000000002', 'user', 'active'),
('11111111-1111-1111-1111-111111111122', '00000000-0000-0000-0000-000000000002', 'user', 'active'),
-- Users (Network 3)
('11111111-1111-1111-1111-111111111131', '00000000-0000-0000-0000-000000000003', 'user', 'active'),
('11111111-1111-1111-1111-111111111132', '00000000-0000-0000-0000-000000000003', 'user', 'active'),
-- Spaces (Network 1, 2, 3)
('22222222-2222-2222-2222-222222222221', '00000000-0000-0000-0000-000000000001', 'space', 'active'),
('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000001', 'space', 'active'),
('22222222-2222-2222-2222-222222222223', '00000000-0000-0000-0000-000000000002', 'space', 'active'),
('22222222-2222-2222-2222-222222222224', '00000000-0000-0000-0000-000000000003', 'space', 'active'),
-- Posts (Network 1, 2, 3)
('33333333-3333-3333-3333-333333333331', '00000000-0000-0000-0000-000000000001', 'post', 'active'),
('33333333-3333-3333-3333-333333333332', '00000000-0000-0000-0000-000000000001', 'post', 'active'),
('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000001', 'post', 'active'),
('33333333-3333-3333-3333-333333333341', '00000000-0000-0000-0000-000000000002', 'post', 'active'),
('33333333-3333-3333-3333-333333333351', '00000000-0000-0000-0000-000000000003', 'post', 'active')
ON CONFLICT DO NOTHING;

-- 2. Tenant Networks & Sites
INSERT INTO network (entity_id, name, slug, status) VALUES
('00000000-0000-0000-0000-000000000001', 'Nexus Global Professional Network', 'nexus-global', 'active'),
('00000000-0000-0000-0000-000000000002', 'Alpha AI Innovations', 'alpha-ai', 'active'),
('00000000-0000-0000-0000-000000000003', 'Beta Systems Enterprise', 'beta-systems', 'active')
ON CONFLICT DO NOTHING;

INSERT INTO site (entity_id, network_id, name, slug, status) VALUES
('00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', 'Nexus Central Hub', 'main', 'active'),
('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000002', 'Alpha Research Portal', 'alpha-portal', 'active'),
('00000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-000000000003', 'Beta Security Gateway', 'beta-gateway', 'active')
ON CONFLICT DO NOTHING;

-- 3. Type Definitions
INSERT INTO type_def (id, network_id, target_kind, type_key, name) VALUES
('a0000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'post', 'article', 'Tech Article'),
('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'post', 'event', 'Live Event'),
('a0000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'post', 'job', 'Job Listing'),
('a0000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000002', 'post', 'article', 'AI Bulletin'),
('a0000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000003', 'post', 'article', 'Compliance Memo')
ON CONFLICT DO NOTHING;

-- 4. Users (App Users) across multi-tenant partitions
INSERT INTO app_user (entity_id, email, phone, display_name, status) VALUES
('11111111-1111-1111-1111-111111111111', 'alex.mercer@nexus.io', '+14155550199', 'Alex Mercer', 'active'),
('11111111-1111-1111-1111-111111111112', 'sarah.jenkins@techcorp.com', '+14155550188', 'Sarah Jenkins', 'active'),
('11111111-1111-1111-1111-111111111113', 'david.chen@aistudio.org', '+14155550177', 'David Chen', 'active'),
('11111111-1111-1111-1111-111111111121', 'lead.ai@alpha.localhost', '+14155550166', 'Elena Rostova', 'active'),
('11111111-1111-1111-1111-111111111122', 'dev@alpha.localhost', '+14155550155', 'Marcus Vance', 'active'),
('11111111-1111-1111-1111-111111111131', 'ciso@beta.localhost', '+14155550144', 'Arthur Pendelton', 'active'),
('11111111-1111-1111-1111-111111111132', 'infra@beta.localhost', '+14155550133', 'Diana Prince', 'active')
ON CONFLICT DO NOTHING;

-- 5. Spaces across multi-tenant partitions
INSERT INTO space (entity_id, network_id, name, slug, space_type, status) VALUES
('22222222-2222-2222-2222-222222222221', '00000000-0000-0000-0000-000000000001', 'Acme AI Innovations', 'acme-ai', 'organization', 'active'),
('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000001', 'Go Platform Architecture Guild', 'go-guild', 'group', 'active'),
('22222222-2222-2222-2222-222222222223', '00000000-0000-0000-0000-000000000002', 'Alpha LLM Reasoning Cluster', 'alpha-llm', 'engineering', 'active'),
('22222222-2222-2222-2222-222222222224', '00000000-0000-0000-0000-000000000003', 'Beta Cyber Defense Operations', 'beta-secops', 'operations', 'active')
ON CONFLICT DO NOTHING;

-- 6. Dynamic Content Posts across multi-tenant partitions
INSERT INTO post (entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status) VALUES
('33333333-3333-3333-3333-333333333331', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000001', 'Scaling Modular Monoliths with Go & PostgreSQL RLS', 'scaling-modular-monoliths', 'How we achieved 50,000 req/sec with RLS tenant boundaries and transactional outbox events.', 'published'),
('33333333-3333-3333-3333-333333333332', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000002', 'Global Developer Summit 2026', 'global-dev-summit-2026', 'Join 5,000+ engineers for keynotes on AI agents, dynamic EAV design, and real-time streaming.', 'published'),
('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000003', 'Staff Backend Systems Engineer (Go & PostgreSQL)', 'staff-backend-engineer', 'We are looking for a Staff Engineer to lead high-scale database architecture and API design.', 'published'),
('33333333-3333-3333-3333-333333333341', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000012', 'a0000000-0000-0000-0000-000000000011', 'Alpha Tenant: Autonomous Code Generation Pipeline', 'alpha-autonomous-pipeline', 'Our dynamic agents are executing real-time design validation over PostgreSQL row isolation on Network ID 2.', 'published'),
('33333333-3333-3333-3333-333333333351', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000013', 'a0000000-0000-0000-0000-000000000021', 'Beta Systems: SOC 2 Type II Compliance Attestation', 'beta-soc2-attestation', 'We have successfully verified zero leakages between multi-tenant boundaries using SET LOCAL RLS parameters on Network ID 3.', 'published')
ON CONFLICT DO NOTHING;

-- 7. Full-Text Search Projections
INSERT INTO search_document (network_id, subject_entity_id, entity_kind, title, content_text, tsv_content) VALUES
('00000000-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333331', 'post', 'Scaling Modular Monoliths with Go & PostgreSQL RLS', 'How we achieved 50,000 req/sec with RLS tenant boundaries.', to_tsvector('english', 'Scaling Modular Monoliths with Go & PostgreSQL RLS How we achieved 50,000 req/sec with RLS tenant boundaries.')),
('00000000-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333332', 'post', 'Global Developer Summit 2026', 'Join 5,000+ engineers for keynotes on AI agents and dynamic EAV design.', to_tsvector('english', 'Global Developer Summit 2026 Join 5,000+ engineers for keynotes on AI agents and dynamic EAV design.')),
('00000000-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'post', 'Staff Backend Systems Engineer (Go & PostgreSQL)', 'We are looking for a Staff Engineer to lead high-scale database architecture.', to_tsvector('english', 'Staff Backend Systems Engineer (Go & PostgreSQL) We are looking for a Staff Engineer to lead high-scale database architecture.'))
ON CONFLICT (subject_entity_id) DO NOTHING;

-- 8. Memberships across multi-tenant networks
INSERT INTO membership (id, network_id, user_entity_id, space_entity_id, status) VALUES
('44444444-4444-4444-4444-444444444411', '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222221', 'active'),
('44444444-4444-4444-4444-444444444412', '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111112', '22222222-2222-2222-2222-222222222222', 'active'),
('44444444-4444-4444-4444-444444444413', '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111113', NULL, 'active'),
('44444444-4444-4444-4444-444444444421', '00000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111121', '22222222-2222-2222-2222-222222222223', 'active'),
('44444444-4444-4444-4444-444444444431', '00000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111131', '22222222-2222-2222-2222-222222222224', 'active')
ON CONFLICT DO NOTHING;

-- 9. Dynamic Schema Definitions and Fields
INSERT INTO schema_def (id, network_id, schema_key, version, name, description, is_locked) VALUES
('55555555-5555-5555-5555-555555555501', '00000000-0000-0000-0000-000000000001', 'article_schema', 1, 'Standard Tech Article Schema', 'Core dynamic attributes for platform content engineering.', true),
('55555555-5555-5555-5555-555555555502', '00000000-0000-0000-0000-000000000002', 'neural_model_schema', 1, 'Alpha Neural Model Evaluation Schema', 'EAV tracking for parameter counts and inference benchmarks.', false)
ON CONFLICT DO NOTHING;

INSERT INTO field_def (id, schema_def_id, field_key, name, data_type, is_required, is_searchable, sort_order) VALUES
('66666666-6666-6666-6666-666666666601', '55555555-5555-5555-5555-555555555501', 'reading_time_minutes', 'Estimated Reading Time (Min)', 'number', true, true, 1),
('66666666-6666-6666-6666-666666666602', '55555555-5555-5555-5555-555555555501', 'primary_topic', 'Primary Engineering Domain', 'text', true, true, 2),
('66666666-6666-6666-6666-666666666603', '55555555-5555-5555-5555-555555555502', 'parameter_count_billions', 'Model Parameters (B)', 'number', true, true, 1),
('66666666-6666-6666-6666-666666666604', '55555555-5555-5555-5555-555555555502', 'benchmark_mmlu_score', 'MMLU Benchmark Accuracy', 'number', false, true, 2)
ON CONFLICT DO NOTHING;

-- 10. Page Builder Blocks (CMS Instances)
INSERT INTO page_block (id, network_id, subject_entity_id, block_type, sort_order) VALUES
('77777777-7777-7777-7777-777777777701', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', 'HeroBanner', 1),
('77777777-7777-7777-7777-777777777702', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000011', 'ArticleGrid', 2),
('77777777-7777-7777-7777-777777777703', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000012', 'NeuralMetricsDashboard', 1),
('77777777-7777-7777-7777-777777777704', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000013', 'SecurityAttestationViewer', 1)
ON CONFLICT DO NOTHING;

