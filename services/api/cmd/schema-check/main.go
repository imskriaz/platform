// Command schema-check rebuilds the authoritative migration and seed in an
// isolated PostgreSQL database, verifies the resulting table set and forced
// RLS, and removes the database before returning.
package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/url"
	"os"
	"regexp"
	"slices"
	"strings"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

const shadowDatabaseName = "alumnicommons_schema_check"

var createTablePattern = regexp.MustCompile(`(?m)^CREATE TABLE ([a-z_]+) \(`)

var executionTimePattern = regexp.MustCompile(`Execution Time: ([0-9.]+ ms)`)

func main() {
	if err := run(context.Background()); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	migrationURL := os.Getenv("MIGRATION_DATABASE_URL")
	if migrationURL == "" {
		return fmt.Errorf("MIGRATION_DATABASE_URL is required")
	}
	maintenanceURL, shadowURL, err := databaseURLs(migrationURL)
	if err != nil {
		return err
	}
	maintenance, err := sql.Open("pgx", maintenanceURL)
	if err != nil {
		return fmt.Errorf("open maintenance database: %w", err)
	}
	defer maintenance.Close()
	if err := maintenance.PingContext(ctx); err != nil {
		return fmt.Errorf("connect maintenance database: %w", err)
	}
	if err := recreateShadow(ctx, maintenance); err != nil {
		return err
	}
	defer func() {
		if _, dropErr := maintenance.ExecContext(
			context.Background(),
			"DROP DATABASE IF EXISTS "+shadowDatabaseName+" WITH (FORCE)",
		); dropErr != nil {
			log.Printf("remove shadow database: %v", dropErr)
		}
	}()

	shadow, err := sql.Open("pgx", shadowURL)
	if err != nil {
		return fmt.Errorf("open shadow database: %w", err)
	}
	defer shadow.Close()
	if err := goose.SetDialect("postgres"); err != nil {
		return fmt.Errorf("configure migration dialect: %w", err)
	}
	if err := goose.UpContext(ctx, shadow, "db/migrations"); err != nil {
		return fmt.Errorf("migrate shadow database: %w", err)
	}
	seed, err := os.ReadFile("db/seeds/seed.sql")
	if err != nil {
		return fmt.Errorf("read seed: %w", err)
	}
	if _, err := shadow.ExecContext(ctx, string(seed)); err != nil {
		return fmt.Errorf("seed shadow database: %w", err)
	}
	if _, err := shadow.ExecContext(ctx, string(seed)); err != nil {
		return fmt.Errorf("reapply deterministic seed: %w", err)
	}
	expectedTables, err := migrationTables("db/migrations/00001_schema.sql")
	if err != nil {
		return err
	}
	if err := verifyTables(ctx, shadow, expectedTables); err != nil {
		return err
	}
	if err := verifyEnglishPackage(ctx, shadow); err != nil {
		return err
	}
	if err := verifyPlatformURL(ctx, shadow); err != nil {
		return err
	}
	if err := verifyLocalSiteAliases(ctx, shadow); err != nil {
		return err
	}
	if err := verifySessionRevocation(ctx, shadow); err != nil {
		return err
	}
	if err := verifyCriticalQueryPlans(ctx, shadow); err != nil {
		return err
	}
	fmt.Printf("Schema check passed: %d application tables, forced RLS, deterministic seed.\n", len(expectedTables))
	return nil
}

func verifyLocalSiteAliases(ctx context.Context, database *sql.DB) error {
	rows, err := database.QueryContext(ctx, `
		SELECT site_id::TEXT, value_text
		FROM site_meta
		WHERE meta_key = 'hostname_alias.local'
		ORDER BY site_id`)
	if err != nil {
		return fmt.Errorf("read deterministic local Site aliases: %w", err)
	}
	defer rows.Close()
	actual := []string{}
	for rows.Next() {
		var siteID string
		var hostname string
		if err := rows.Scan(&siteID, &hostname); err != nil {
			return fmt.Errorf("scan deterministic local Site alias: %w", err)
		}
		actual = append(actual, siteID+"="+hostname)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate deterministic local Site aliases: %w", err)
	}
	expected := []string{
		"11=site-11.alumnicommons.localhost",
		"12=site-12.alumnicommons.localhost",
		"21=site-21.alumnicommons.localhost",
		"22=site-22.alumnicommons.localhost",
		"31=localhost",
	}
	if !slices.Equal(actual, expected) {
		return fmt.Errorf("local Site aliases = %v, want %v", actual, expected)
	}
	return nil
}

func databaseURLs(raw string) (string, string, error) {
	parsed, err := url.Parse(raw)
	if err != nil {
		return "", "", fmt.Errorf("parse MIGRATION_DATABASE_URL: %w", err)
	}
	if parsed.Scheme != "postgres" && parsed.Scheme != "postgresql" {
		return "", "", fmt.Errorf("MIGRATION_DATABASE_URL must use postgres or postgresql")
	}
	maintenance := *parsed
	maintenance.Path = "/postgres"
	shadow := *parsed
	shadow.Path = "/" + shadowDatabaseName
	return maintenance.String(), shadow.String(), nil
}

func recreateShadow(ctx context.Context, database *sql.DB) error {
	if _, err := database.ExecContext(ctx, "DROP DATABASE IF EXISTS "+shadowDatabaseName+" WITH (FORCE)"); err != nil {
		return fmt.Errorf("drop previous shadow database: %w", err)
	}
	if _, err := database.ExecContext(ctx, "CREATE DATABASE "+shadowDatabaseName); err != nil {
		return fmt.Errorf("create shadow database: %w", err)
	}
	return nil
}

func migrationTables(path string) ([]string, error) {
	content, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read baseline migration: %w", err)
	}
	matches := createTablePattern.FindAllStringSubmatch(string(content), -1)
	tables := make([]string, 0, len(matches))
	for _, match := range matches {
		tables = append(tables, match[1])
	}
	slices.Sort(tables)
	if len(tables) == 0 {
		return nil, fmt.Errorf("baseline migration declares no application tables")
	}
	return tables, nil
}

func verifyTables(ctx context.Context, database *sql.DB, expected []string) error {
	rows, err := database.QueryContext(ctx, `
		SELECT relname
		FROM pg_catalog.pg_class AS table_class
		JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = table_class.relnamespace
		WHERE namespace.nspname = 'public'
		  AND table_class.relkind IN ('r', 'p')
		  AND relname <> 'goose_db_version'
		ORDER BY relname`)
	if err != nil {
		return fmt.Errorf("list shadow tables: %w", err)
	}
	defer rows.Close()
	actual := make([]string, 0, len(expected))
	for rows.Next() {
		var table string
		if err := rows.Scan(&table); err != nil {
			return fmt.Errorf("read shadow table: %w", err)
		}
		actual = append(actual, table)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("list shadow tables: %w", err)
	}
	if !slices.Equal(actual, expected) {
		return fmt.Errorf("shadow table set differs: expected %s; actual %s", strings.Join(expected, ", "), strings.Join(actual, ", "))
	}

	var incomplete int
	if err := database.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM pg_catalog.pg_class AS table_class
		JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = table_class.relnamespace
		WHERE namespace.nspname = 'public'
		  AND table_class.relname = ANY($1)
		  AND (NOT table_class.relrowsecurity OR NOT table_class.relforcerowsecurity)`, expected).Scan(&incomplete); err != nil {
		return fmt.Errorf("verify shadow RLS: %w", err)
	}
	if incomplete != 0 {
		return fmt.Errorf("%d application tables do not force RLS", incomplete)
	}
	var removedColumns string
	if err := database.QueryRowContext(ctx, `
		WITH removed(table_name, column_name) AS (
			VALUES
				('networks', 'slug'),
				('sites', 'slug'),
				('users', 'username'),
				('users', 'last_login_at'),
				('user_data', 'headline'),
				('field_groups', 'presentation_json'),
				('setting', 'scope_type'),
				('packages', 'scope_type'),
				('form', 'success_message'),
				('term_relationship', 'id'),
				('term_relationship', 'created_at'),
				('channels', 'site_scope_id')
		)
		SELECT COALESCE(STRING_AGG(columns.table_name || '.' || columns.column_name, ', '), '')
		FROM information_schema.columns AS columns
		JOIN removed USING (table_name, column_name)
		WHERE columns.table_schema = 'public'`).Scan(&removedColumns); err != nil {
		return fmt.Errorf("verify removed schema columns: %w", err)
	}
	if removedColumns != "" {
		return fmt.Errorf("schema retains removed columns: %s", removedColumns)
	}
	var phoneIdentityColumns int
	if err := database.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM information_schema.columns
		WHERE table_schema = 'public'
		  AND table_name = 'users'
		  AND column_name = 'phone'`).Scan(&phoneIdentityColumns); err != nil {
		return fmt.Errorf("verify global user phone identity: %w", err)
	}
	if phoneIdentityColumns != 1 {
		return fmt.Errorf("global users.phone identity column is missing")
	}
	var relationshipPrimaryKey string
	if err := database.QueryRowContext(ctx, `
		SELECT STRING_AGG(attribute.attname, ',' ORDER BY key.ordinality)
		FROM pg_constraint AS constraint_row
		CROSS JOIN LATERAL UNNEST(constraint_row.conkey)
			WITH ORDINALITY AS key(attribute_number, ordinality)
		JOIN pg_attribute AS attribute
		  ON attribute.attrelid = constraint_row.conrelid
		 AND attribute.attnum = key.attribute_number
		WHERE constraint_row.conrelid = 'term_relationship'::REGCLASS
		  AND constraint_row.contype = 'p'`).Scan(&relationshipPrimaryKey); err != nil {
		return fmt.Errorf("verify term relationship primary key: %w", err)
	}
	if relationshipPrimaryKey != "term_id,post_id" {
		return fmt.Errorf("term relationship primary key = %q, want term_id,post_id", relationshipPrimaryKey)
	}
	var channelIndexDefinition string
	var channelIndexUnique bool
	var channelIndexNullsNotDistinct bool
	if err := database.QueryRowContext(ctx, `
		SELECT PG_GET_INDEXDEF(index_row.indexrelid),
		       index_row.indisunique,
		       index_row.indnullsnotdistinct
		FROM pg_index AS index_row
		WHERE index_row.indexrelid = 'channels_scope_key_unique'::REGCLASS`).Scan(
		&channelIndexDefinition,
		&channelIndexUnique,
		&channelIndexNullsNotDistinct,
	); err != nil {
		return fmt.Errorf("verify Channel scope uniqueness: %w", err)
	}
	if !channelIndexUnique || !channelIndexNullsNotDistinct ||
		!strings.Contains(channelIndexDefinition, "(network_id, site_id, channel_key)") {
		return fmt.Errorf("Channel scope uniqueness is invalid: %s", channelIndexDefinition)
	}
	return nil
}

func verifyEnglishPackage(ctx context.Context, database *sql.DB) error {
	var count int
	if err := database.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM packages
		WHERE CASE
		          WHEN network_id IS NULL THEN 'platform'
		          WHEN site_id IS NULL THEN 'network'
		          ELSE 'site'
		      END = 'platform'
		  AND package_key = 'english'
		  AND package_type = 'language' AND status = 'enabled'`).Scan(&count); err != nil {
		return fmt.Errorf("verify English package: %w", err)
	}
	if count != 1 {
		return fmt.Errorf("expected one enabled platform English language package, found %d", count)
	}
	return nil
}

func verifyPlatformURL(ctx context.Context, database *sql.DB) error {
	var value string
	err := database.QueryRowContext(ctx, `
		SELECT value_text
		FROM setting
		WHERE network_id IS NULL
		  AND site_id IS NULL
		  AND setting_key = 'platform_url'
		  AND value_kind = 'text'
		  AND EXISTS (
			SELECT 1
			FROM sites
			WHERE hostname = 'new.alumnicommons.com'
			  AND path_prefix = '/'
			  AND status = 'active'
		  )`).Scan(&value)
	if err != nil {
		return fmt.Errorf("verify Platform URL: %w", err)
	}
	if value != "https://new.alumnicommons.com" {
		return fmt.Errorf("unexpected Platform URL %q", value)
	}
	return nil
}

func verifySessionRevocation(ctx context.Context, database *sql.DB) error {
	const tokenHash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	if _, err := database.ExecContext(ctx, `
		INSERT INTO user_session (user_id, token_hash, client_type, expires_at)
		VALUES (101, $1, 'mobile', NOW() + INTERVAL '1 hour')`, tokenHash); err != nil {
		return fmt.Errorf("seed revocable session: %w", err)
	}
	tx, err := database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin runtime revocation check: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `SET LOCAL ROLE app_runtime`); err != nil {
		return fmt.Errorf("assume runtime role: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.session_token_hash', $1, true)`, tokenHash); err != nil {
		return fmt.Errorf("set session revocation context: %w", err)
	}
	result, err := tx.ExecContext(ctx, `
		UPDATE user_session
		SET revoked_at = NOW()
		WHERE token_hash = $1 AND revoked_at IS NULL`, tokenHash)
	if err != nil {
		return fmt.Errorf("revoke own runtime session: %w", err)
	}
	updated, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read session revocation result: %w", err)
	}
	if updated != 1 {
		return fmt.Errorf("expected one runtime session revocation, updated %d", updated)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit runtime session revocation: %w", err)
	}
	return nil
}

type criticalQueryPlan struct {
	name          string
	expectedIndex string
	query         string
}

func verifyCriticalQueryPlans(ctx context.Context, database *sql.DB) error {
	if _, err := database.ExecContext(ctx, `
		INSERT INTO networks (id, name)
		SELECT 10000 + value,
		       'Plan Network ' || LPAD(value::TEXT, 5, '0')
		FROM generate_series(1, 4096) AS value;

		INSERT INTO sites (id, network_id, name, hostname, path_prefix, is_primary)
		SELECT 20000 + value,
		       10000 + value,
		       'Plan Site ' || LPAD(value::TEXT, 5, '0'),
		       'plan-' || LPAD(value::TEXT, 5, '0') || '.example.test',
		       '/',
		       TRUE
		FROM generate_series(1, 4096) AS value;

		INSERT INTO user_session (user_id, token_hash, client_type, expires_at)
		SELECT 101, LPAD(TO_HEX(value), 64, '0'), 'mobile', NOW() + INTERVAL '1 hour'
		FROM generate_series(1, 4096) AS value;

		INSERT INTO otp (
			network_id, site_id, purpose, channel_type, recipient, code_hash, expires_at
		)
		SELECT 10000 + value,
		       20000 + value,
		       'login',
		       'email',
		       'plan-' || LPAD(value::TEXT, 5, '0') || '@example.test',
		       LPAD(TO_HEX(value), 64, '0'),
		       NOW() + INTERVAL '10 minutes'
		FROM generate_series(1, 4096) AS value;

		INSERT INTO packages (
			network_id, site_id, package_key, package_type, status
		)
		SELECT 10000 + value,
		       20000 + value,
		       'plan-module-' || value,
		       'module',
		       'enabled'
		FROM generate_series(1, 4096) AS value;

		INSERT INTO setting (
			network_id, site_id, setting_key, value_kind, value_boolean
		)
		SELECT 10000 + value,
		       20000 + value,
		       'plan.setting.' || value,
		       'boolean',
		       TRUE
		FROM generate_series(1, 4096) AS value;

		ANALYZE networks;
		ANALYZE sites;
		ANALYZE user_session;
		ANALYZE otp;
		ANALYZE packages;
		ANALYZE setting;`); err != nil {
		return fmt.Errorf("seed representative query-plan data: %w", err)
	}

	plans := []criticalQueryPlan{
		{
			name:          "admin network prefix search",
			expectedIndex: "networks_name_search_idx",
			query: `SELECT id FROM networks
				WHERE LOWER(name) LIKE 'plan network 04096%'
				ORDER BY name, id LIMIT 50`,
		},
		{
			name:          "tenant hostname and path resolution",
			expectedIndex: "sites_address_unique",
			query: `SELECT id FROM sites
				WHERE LOWER(hostname) = 'plan-04096.example.test' AND path_prefix = '/'`,
		},
		{
			name:          "admin Site hostname prefix search",
			expectedIndex: "sites_address_unique",
			query: `SELECT id FROM sites
				WHERE LOWER(hostname) LIKE 'plan-04096%'
				ORDER BY id LIMIT 50`,
		},
		{
			name:          "opaque session resolution",
			expectedIndex: "user_session_token_unique",
			query: `SELECT user_id FROM user_session
				WHERE token_hash = '0000000000000000000000000000000000000000000000000000000000001000'
				  AND expires_at > NOW() AND revoked_at IS NULL`,
		},
		{
			name:          "active OTP resolution",
			expectedIndex: "otp_active_lookup_idx",
			query: `SELECT id FROM otp
				WHERE network_id = 14096 AND site_id = 24096
				  AND purpose = 'login' AND channel_type = 'email'
				  AND LOWER(recipient) = 'plan-04096@example.test'
				  AND consumed_at IS NULL
				ORDER BY id DESC LIMIT 1`,
		},
		{
			name:          "Site-scoped package resolution",
			expectedIndex: "packages_scope_status_idx",
			query: `SELECT id FROM packages
				WHERE network_id = 14096 AND site_id = 24096
				  AND package_type = 'module' AND status = 'enabled'
				ORDER BY id LIMIT 50`,
		},
		{
			name:          "Site-scoped setting resolution",
			expectedIndex: "setting_key_unique",
			query: `SELECT id FROM setting
				WHERE network_id = 14096 AND site_id = 24096
				  AND setting_key = 'plan.setting.4096'`,
		},
		{
			name:          "Platform URL resolution",
			expectedIndex: "setting_key_unique",
			query: `SELECT value_text FROM setting
				WHERE network_id IS NULL AND site_id IS NULL
				  AND setting_key = 'platform_url'`,
		},
	}

	for _, plan := range plans {
		if err := verifyCriticalQueryPlan(ctx, database, plan); err != nil {
			return err
		}
	}
	return nil
}

func verifyCriticalQueryPlan(ctx context.Context, database *sql.DB, plan criticalQueryPlan) error {
	rows, err := database.QueryContext(ctx, "EXPLAIN (ANALYZE, BUFFERS) "+plan.query)
	if err != nil {
		return fmt.Errorf("explain %s: %w", plan.name, err)
	}
	defer rows.Close()
	lines := make([]string, 0, 16)
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			return fmt.Errorf("read %s query plan: %w", plan.name, err)
		}
		lines = append(lines, line)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read %s query plan: %w", plan.name, err)
	}
	joined := strings.Join(lines, "\n")
	if !strings.Contains(joined, plan.expectedIndex) {
		return fmt.Errorf("%s did not use %s:\n%s", plan.name, plan.expectedIndex, joined)
	}
	if strings.Contains(joined, "external merge") || strings.Contains(joined, "Disk:") || strings.Contains(joined, "temp read=") || strings.Contains(joined, "temp written=") {
		return fmt.Errorf("%s spilled to disk:\n%s", plan.name, joined)
	}
	timing := executionTimePattern.FindStringSubmatch(joined)
	if len(timing) != 2 {
		return fmt.Errorf("%s plan did not report execution time", plan.name)
	}
	fmt.Printf("Query plan passed: %s via %s (%s).\n", plan.name, plan.expectedIndex, timing[1])
	return nil
}
