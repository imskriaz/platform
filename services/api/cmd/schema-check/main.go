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
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

const shadowDatabasePrefix = "alumnicommons_schema_check_"

var canonicalTables = []string{
	"assets", "channel_meta", "channels", "field_groups", "field_meta", "fields",
	"form", "form_data", "form_meta", "network_meta", "networks", "notification_meta",
	"notifications", "otp", "packages", "page_block", "post", "post_distribution", "post_meta", "role_assignments", "role_capabilities", "roles", "setting",
	"site_meta", "sites", "term", "term_meta", "term_relationship", "user_data",
	"user_meta", "user_session", "users",
}

var createTablePattern = regexp.MustCompile(`(?m)^CREATE TABLE ([a-z_]+) \(`)

var executionTimePattern = regexp.MustCompile(`Execution Time: ([0-9.]+ ms)`)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	if err := run(ctx); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	migrationURL := os.Getenv("MIGRATION_DATABASE_URL")
	if migrationURL == "" {
		return fmt.Errorf("MIGRATION_DATABASE_URL is required")
	}
	shadowDatabaseName := fmt.Sprintf("%s%d", shadowDatabasePrefix, os.Getpid())
	maintenanceURL, shadowURL, err := databaseURLs(migrationURL, shadowDatabaseName)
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
	if err := recreateShadow(ctx, maintenance, shadowDatabaseName); err != nil {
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
	roleLock, err := maintenance.Conn(ctx)
	if err != nil {
		return fmt.Errorf("reserve migration role lock connection: %w", err)
	}
	defer roleLock.Close()
	if _, err := roleLock.ExecContext(ctx, `SELECT PG_ADVISORY_LOCK(HASHTEXTEXTENDED('alumnicommons.app_runtime.role', 0))`); err != nil {
		return fmt.Errorf("lock cluster-global migration role: %w", err)
	}
	if err := goose.UpContext(ctx, shadow, "db/migrations"); err != nil {
		return fmt.Errorf("migrate shadow database: %w", err)
	}
	if _, err := roleLock.ExecContext(ctx, `SELECT PG_ADVISORY_UNLOCK(HASHTEXTEXTENDED('alumnicommons.app_runtime.role', 0))`); err != nil {
		return fmt.Errorf("unlock cluster-global migration role: %w", err)
	}
	seed, err := os.ReadFile("db/seeds/seed.sql")
	if err != nil {
		return fmt.Errorf("read seed: %w", err)
	}
	if _, err := shadow.ExecContext(ctx, string(seed)); err != nil {
		return fmt.Errorf("seed shadow database: %w", err)
	}
	seedVersion, err := deterministicSeedVersion(ctx, shadow)
	if err != nil {
		return err
	}
	if _, err := shadow.ExecContext(ctx, string(seed)); err != nil {
		return fmt.Errorf("reapply deterministic seed: %w", err)
	}
	reappliedSeedVersion, err := deterministicSeedVersion(ctx, shadow)
	if err != nil {
		return err
	}
	if reappliedSeedVersion != seedVersion {
		return fmt.Errorf("deterministic seed rewrote canonical rows on reapplication")
	}
	expectedTables, err := migrationTables("db/migrations/00001_schema.sql")
	if err != nil {
		return err
	}
	if !slices.Equal(expectedTables, canonicalTables) {
		return fmt.Errorf("baseline table authority differs: expected %s; declared %s", strings.Join(canonicalTables, ", "), strings.Join(expectedTables, ", "))
	}
	if err := verifyTables(ctx, shadow, canonicalTables); err != nil {
		return err
	}
	if err := verifyEnglishPackage(ctx, shadow); err != nil {
		return err
	}
	if err := verifyNetworkRootInvariants(ctx, shadow); err != nil {
		return err
	}
	if err := verifyLocalSiteAliases(ctx, shadow); err != nil {
		return err
	}
	if err := verifyURLContract(ctx, shadow); err != nil {
		return err
	}
	if err := verifySeedSequences(ctx, shadow); err != nil {
		return err
	}
	if err := verifySessionRevocation(ctx, shadow); err != nil {
		return err
	}
	if err := verifySessionUserVisibility(ctx, shadow); err != nil {
		return err
	}
	if err := verifyTenantIsolation(ctx, shadow); err != nil {
		return err
	}
	if err := verifyIntegrityConstraints(ctx, shadow); err != nil {
		return err
	}
	if err := verifyCriticalQueryPlans(ctx, shadow); err != nil {
		return err
	}
	fmt.Printf("Schema check passed: %d application tables, forced RLS, tenant isolation, deterministic seed.\n", len(canonicalTables))
	return nil
}

func verifyLocalSiteAliases(ctx context.Context, database *sql.DB) error {
	rows, err := database.QueryContext(ctx, `
		SELECT site_id::TEXT, value_text
		FROM site_meta
		WHERE meta_key = 'url_alias.local'
		ORDER BY site_id`)
	if err != nil {
		return fmt.Errorf("read deterministic local Site aliases: %w", err)
	}
	defer rows.Close()
	actual := []string{}
	for rows.Next() {
		var siteID string
		var aliasURL string
		if err := rows.Scan(&siteID, &aliasURL); err != nil {
			return fmt.Errorf("scan deterministic local Site alias: %w", err)
		}
		actual = append(actual, siteID+"="+aliasURL)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate deterministic local Site aliases: %w", err)
	}
	expected := []string{
		"11=http://site-11.alumnicommons.localhost",
		"12=http://site-12.alumnicommons.localhost",
		"21=http://site-21.alumnicommons.localhost",
		"22=http://site-22.alumnicommons.localhost",
		"31=http://localhost",
	}
	if !slices.Equal(actual, expected) {
		return fmt.Errorf("local Site aliases = %v, want %v", actual, expected)
	}
	return nil
}

func verifyURLContract(ctx context.Context, database *sql.DB) error {
	var host, authority, origin, pathPrefix, rootPath string
	if err := database.QueryRowContext(ctx, `
		SELECT site_url_host('http://[fd00::1]:8080/community'),
		       site_url_authority('http://[fd00::1]:8080/community'),
		       site_url_origin('http://[fd00::1]:8080/community'),
		       site_url_path_prefix('http://[fd00::1]:8080/community'),
		       site_url_path_prefix('https://new.alumnicommons.com')`).Scan(
		&host, &authority, &origin, &pathPrefix, &rootPath,
	); err != nil {
		return fmt.Errorf("verify canonical URL extractors: %w", err)
	}
	if host != "fd00::1" || authority != "[fd00::1]:8080" ||
		origin != "http://[fd00::1]:8080" || pathPrefix != "/community" || rootPath != "/" {
		return fmt.Errorf("canonical URL extractors returned host=%q authority=%q origin=%q path=%q root=%q", host, authority, origin, pathPrefix, rootPath)
	}
	var invalidRows int
	if err := database.QueryRowContext(ctx, `
		SELECT
		    (SELECT COUNT(*) FROM sites WHERE NOT site_url_is_valid(url))
		  + (SELECT COUNT(*) FROM site_meta
		     WHERE LEFT(meta_key, 10) = 'url_alias.'
		       AND (value_kind <> 'text' OR NOT site_url_is_valid(value_text)))
		  + (SELECT COUNT(*) FROM site_meta WHERE LEFT(meta_key, 15) = 'hostname_alias.')`).Scan(&invalidRows); err != nil {
		return fmt.Errorf("verify canonical Site and alias URLs: %w", err)
	}
	if invalidRows != 0 {
		return fmt.Errorf("found %d invalid or legacy Site URL rows", invalidRows)
	}
	return nil
}

func verifySeedSequences(ctx context.Context, database *sql.DB) error {
	var emptyTableNextID int64
	if err := database.QueryRowContext(ctx, `SELECT NEXTVAL(PG_GET_SERIAL_SEQUENCE('assets', 'id'))`).Scan(&emptyTableNextID); err != nil {
		return fmt.Errorf("verify empty-table seed sequence: %w", err)
	}
	if emptyTableNextID != 1 {
		return fmt.Errorf("empty assets sequence returned %d, want 1", emptyTableNextID)
	}
	var seededTableNextID int64
	if err := database.QueryRowContext(ctx, `SELECT NEXTVAL(PG_GET_SERIAL_SEQUENCE('networks', 'id'))`).Scan(&seededTableNextID); err != nil {
		return fmt.Errorf("verify populated-table seed sequence: %w", err)
	}
	if seededTableNextID != 4 {
		return fmt.Errorf("seeded networks sequence returned %d, want 4", seededTableNextID)
	}
	return nil
}

func databaseURLs(raw, shadowDatabaseName string) (string, string, error) {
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

func recreateShadow(ctx context.Context, database *sql.DB, shadowDatabaseName string) error {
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

func deterministicSeedVersion(ctx context.Context, database *sql.DB) (string, error) {
	var version string
	err := database.QueryRowContext(ctx, `
		WITH seeded_row AS (
			SELECT 'networks:' || id AS row_key, xmin::TEXT AS row_version FROM networks WHERE id IN (1, 2, 3)
			UNION ALL SELECT 'sites:' || id, xmin::TEXT FROM sites WHERE id IN (11, 12, 21, 22, 31)
			UNION ALL SELECT 'site_meta:' || site_id || ':' || meta_key, xmin::TEXT FROM site_meta WHERE meta_key = 'url_alias.local'
			UNION ALL SELECT 'users:' || id, xmin::TEXT FROM users WHERE id IN (101, 111, 112, 121, 122)
			UNION ALL SELECT 'user_data:' || id, xmin::TEXT FROM user_data WHERE id IN (1, 2, 3, 4)
			UNION ALL SELECT 'roles:' || id, xmin::TEXT FROM roles WHERE id IN (1, 2, 3, 4, 5)
			UNION ALL SELECT 'post:' || id, xmin::TEXT FROM post WHERE id IN (301, 302, 303, 311, 321, 331)
			UNION ALL SELECT 'page_block:' || id, xmin::TEXT FROM page_block WHERE id IN (1, 2, 3, 4, 5)
			UNION ALL SELECT 'term:' || id, xmin::TEXT FROM term WHERE id IN (1, 2, 3)
			UNION ALL SELECT 'term_relationship:' || term_id || ':' || post_id, xmin::TEXT FROM term_relationship
				WHERE (term_id, post_id) IN ((1, 301), (2, 303), (3, 302))
			UNION ALL SELECT 'setting:' || network_id::TEXT || ':' || setting_key, xmin::TEXT FROM setting
				WHERE setting_key = 'users.directory_enabled'
			UNION ALL SELECT 'packages:' || package_key, xmin::TEXT FROM packages
				WHERE network_id IS NULL AND site_id IS NULL AND package_key = 'english'
		)
		SELECT MD5(STRING_AGG(row_key || ':' || row_version, '|' ORDER BY row_key))
		FROM seeded_row`).Scan(&version)
	if err != nil {
		return "", fmt.Errorf("fingerprint deterministic seed: %w", err)
	}
	return version, nil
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
	var missingPolicies string
	if err := database.QueryRowContext(ctx, `
		SELECT COALESCE(STRING_AGG(table_class.relname, ', ' ORDER BY table_class.relname), '')
		FROM pg_catalog.pg_class AS table_class
		JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = table_class.relnamespace
		WHERE namespace.nspname = 'public'
		  AND table_class.relname = ANY($1)
		  AND NOT EXISTS (
		      SELECT 1 FROM pg_catalog.pg_policy AS policy
		      WHERE policy.polrelid = table_class.oid
		  )`, expected).Scan(&missingPolicies); err != nil {
		return fmt.Errorf("verify shadow RLS policies: %w", err)
	}
	if missingPolicies != "" {
		return fmt.Errorf("application tables lack an RLS policy: %s", missingPolicies)
	}
	var removedColumns string
	if err := database.QueryRowContext(ctx, `
		WITH removed(table_name, column_name) AS (
			VALUES
				('networks', 'slug'),
				('sites', 'slug'),
				('sites', 'hostname'),
				('sites', 'path_prefix'),
				('otp', 'target_hostname'),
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
	var siteURLColumns int
	if err := database.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM information_schema.columns
		WHERE table_schema = 'public'
		  AND table_name = 'sites'
		  AND column_name = 'url'
		  AND is_nullable = 'NO'`).Scan(&siteURLColumns); err != nil {
		return fmt.Errorf("verify canonical sites.url: %w", err)
	}
	if siteURLColumns != 1 {
		return fmt.Errorf("canonical non-null sites.url column is missing")
	}
	var redundantIndexes string
	if err := database.QueryRowContext(ctx, `
		SELECT COALESCE(STRING_AGG(index_class.relname, ', ' ORDER BY index_class.relname), '')
		FROM pg_catalog.pg_class AS index_class
		WHERE index_class.relnamespace = 'public'::REGNAMESPACE
		  AND index_class.relkind = 'i'
		  AND index_class.relname = ANY($1)`, []string{
		"site_meta_lookup_idx", "field_meta_lookup_idx", "post_meta_lookup_idx",
		"term_meta_lookup_idx", "form_meta_lookup_idx", "term_relationship_term_idx",
		"sites_address_unique", "site_meta_hostname_alias_unique",
	}).Scan(&redundantIndexes); err != nil {
		return fmt.Errorf("verify removed redundant indexes: %w", err)
	}
	if redundantIndexes != "" {
		return fmt.Errorf("schema retains redundant indexes: %s", redundantIndexes)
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
	var phoneIndexValid bool
	if err := database.QueryRowContext(ctx, `
		SELECT index_row.indisunique
		   AND PG_GET_EXPR(index_row.indpred, index_row.indrelid) = '(phone IS NOT NULL)'
		FROM pg_index AS index_row
		WHERE index_row.indexrelid = 'users_phone_unique'::REGCLASS`).Scan(&phoneIndexValid); err != nil {
		return fmt.Errorf("verify global users.phone uniqueness: %w", err)
	}
	if !phoneIndexValid {
		return fmt.Errorf("global users.phone identity is not uniquely indexed")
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

func verifyNetworkRootInvariants(ctx context.Context, database *sql.DB) error {
	var canonicalTriggerCount int
	if err := database.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM pg_trigger
		WHERE NOT tgisinternal
		  AND tgname IN (
			'networks_require_primary_root',
			'sites_require_primary_root',
			'sites_protect_primary_root'
		  )`).Scan(&canonicalTriggerCount); err != nil {
		return fmt.Errorf("verify canonical Network root triggers: %w", err)
	}
	if canonicalTriggerCount != 3 {
		return fmt.Errorf("expected three canonical Network root triggers, found %d", canonicalTriggerCount)
	}
	var obsoleteObjectCount int
	if err := database.QueryRowContext(ctx, `
		SELECT
			(SELECT COUNT(*) FROM pg_trigger
			 WHERE NOT tgisinternal
			   AND tgname IN ('sites_protect_network_root', 'networks_require_root_site'))
			+
			(SELECT COUNT(*) FROM pg_proc
			 WHERE proname IN ('protect_network_root_site', 'require_network_root_site'))`).Scan(&obsoleteObjectCount); err != nil {
		return fmt.Errorf("verify obsolete Network root objects: %w", err)
	}
	if obsoleteObjectCount != 0 {
		return fmt.Errorf("found %d obsolete Network root trigger or function objects", obsoleteObjectCount)
	}

	for name, statement := range map[string]string{
		"delete root Site":         `DELETE FROM sites WHERE id = 11`,
		"clear root identity":      `UPDATE sites SET is_primary = FALSE WHERE id = 11`,
		"move root across Network": `UPDATE sites SET network_id = 2 WHERE id = 11`,
	} {
		tx, err := database.BeginTx(ctx, nil)
		if err != nil {
			return fmt.Errorf("begin %s check: %w", name, err)
		}
		_, _ = tx.ExecContext(ctx, `SELECT set_config('app.is_platform_admin', 'true', true)`)
		_, operationErr := tx.ExecContext(ctx, statement)
		_ = tx.Rollback()
		if operationErr == nil {
			return fmt.Errorf("schema accepted %s", name)
		}
	}

	tx, err := database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin rootless Network check: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.is_platform_admin', 'true', true)`); err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("set rootless Network context: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO networks (id, name) VALUES (999999999, 'Rootless Network')`); err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("insert rootless Network candidate: %w", err)
	}
	if err := tx.Commit(); err == nil {
		return fmt.Errorf("schema accepted a Network without an active root Site")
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

func verifySessionUserVisibility(ctx context.Context, database *sql.DB) error {
	const validTokenHash = "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
	const expiredTokenHash = "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
	const revokedTokenHash = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
	tx, err := database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin session user visibility check: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO users (id, email, display_name, is_platform_admin)
		VALUES (9101, 'unrelated-platform-admin@example.test', 'Unrelated Platform Admin', TRUE)`); err != nil {
		return fmt.Errorf("seed unrelated Platform administrator: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO user_session (user_id, token_hash, client_type, expires_at, revoked_at, created_at)
		VALUES
		    (101, $1, 'mobile', NOW() + INTERVAL '1 hour', NULL, NOW()),
		    (101, $2, 'mobile', NOW() - INTERVAL '1 hour', NULL, NOW() - INTERVAL '2 hours'),
		    (101, $3, 'mobile', NOW() + INTERVAL '1 hour', NOW(), NOW())`, validTokenHash, expiredTokenHash, revokedTokenHash); err != nil {
		return fmt.Errorf("seed session user visibility cases: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SET LOCAL ROLE app_runtime`); err != nil {
		return fmt.Errorf("assume runtime role for session user visibility: %w", err)
	}
	for _, key := range []string{"app.is_platform_admin", "app.is_authentication", "app.network_id", "app.user_id"} {
		if _, err := tx.ExecContext(ctx, `SELECT set_config($1, '', true)`, key); err != nil {
			return fmt.Errorf("clear session user visibility context %s: %w", key, err)
		}
	}
	assertVisibleUser := func(tokenHash string, expectedCount int, expectedID int64) error {
		if _, err := tx.ExecContext(ctx, `SELECT set_config('app.session_token_hash', $1, true)`, tokenHash); err != nil {
			return fmt.Errorf("set session user visibility token: %w", err)
		}
		var count int
		var id int64
		if err := tx.QueryRowContext(ctx, `
			SELECT COUNT(*), COALESCE(MAX(id), 0)
			FROM users`).Scan(&count, &id); err != nil {
			return fmt.Errorf("read session-visible users: %w", err)
		}
		if count != expectedCount || id != expectedID {
			return fmt.Errorf("session token exposed count=%d max_id=%d, want count=%d max_id=%d", count, id, expectedCount, expectedID)
		}
		return nil
	}
	if err := assertVisibleUser(validTokenHash, 1, 101); err != nil {
		return err
	}
	if err := assertVisibleUser(expiredTokenHash, 0, 0); err != nil {
		return err
	}
	if err := assertVisibleUser(revokedTokenHash, 0, 0); err != nil {
		return err
	}
	return nil
}

func verifyTenantIsolation(ctx context.Context, database *sql.DB) error {
	tx, err := database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin tenant isolation check: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO users (id, email, display_name) VALUES (9113, 'inactive-member@example.test', 'Inactive member');
		INSERT INTO user_data (id, network_id, user_id, record_type, member_slug, role, status, joined_at)
		VALUES (9013, 1, 9113, 'membership', 'inactive-member', 'member', 'inactive', NOW());
		INSERT INTO assets (network_id, site_id, uploaded_by_user_id, object_key, file_name, mime_type, size_bytes, checksum_sha256)
		VALUES
			(1, 11, 101, 'isolation/site-11', 'site-11.pdf', 'application/pdf', 1, REPEAT('a', 64)),
			(1, 12, 101, 'isolation/site-12', 'site-12.pdf', 'application/pdf', 1, REPEAT('b', 64))`); err != nil {
		return fmt.Errorf("seed tenant isolation edge case: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SET LOCAL ROLE app_runtime`); err != nil {
		return fmt.Errorf("assume runtime role for tenant isolation: %w", err)
	}
	for _, key := range []string{"app.is_platform_admin", "app.is_network_admin", "app.is_authentication", "app.network_id", "app.site_id", "app.user_id", "app.session_token_hash"} {
		if _, err := tx.ExecContext(ctx, `SELECT set_config($1, '', true)`, key); err != nil {
			return fmt.Errorf("clear tenant isolation context %s: %w", key, err)
		}
	}
	var visible int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&visible); err != nil {
		return fmt.Errorf("read users without trusted context: %w", err)
	}
	if visible != 0 {
		return fmt.Errorf("runtime role exposed %d users without trusted context", visible)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.network_id', '1', true), set_config('app.user_id', '112', true)`); err != nil {
		return fmt.Errorf("set member tenant isolation context: %w", err)
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&visible); err != nil {
		return fmt.Errorf("read same-Network users: %w", err)
	}
	if visible != 2 {
		return fmt.Errorf("member saw %d users, want exactly 2 same-Network users", visible)
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM assets`).Scan(&visible); err != nil {
		return fmt.Errorf("read assets without a resolved Site: %w", err)
	}
	if visible != 0 {
		return fmt.Errorf("member saw %d assets without a resolved Site", visible)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.site_id', '11', true)`); err != nil {
		return fmt.Errorf("set Site tenant isolation context: %w", err)
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM assets`).Scan(&visible); err != nil {
		return fmt.Errorf("read current-Site assets: %w", err)
	}
	if visible != 1 {
		return fmt.Errorf("member saw %d assets, want exactly 1 current-Site asset", visible)
	}
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM user_data WHERE network_id = 2`).Scan(&visible); err != nil {
		return fmt.Errorf("read cross-Network user data: %w", err)
	}
	if visible != 0 {
		return fmt.Errorf("member saw %d cross-Network user_data rows", visible)
	}
	if _, err := tx.ExecContext(ctx, `SAVEPOINT reject_role_policy_write`); err != nil {
		return fmt.Errorf("create role-policy write savepoint: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO roles (scope_type, network_id, role_key) VALUES ('network', 1, 'guest')`); err == nil {
		return fmt.Errorf("standard member wrote Network role policy")
	}
	if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT reject_role_policy_write`); err != nil {
		return fmt.Errorf("recover role-policy write check: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SAVEPOINT reject_privilege_escalation`); err != nil {
		return fmt.Errorf("create privilege-escalation savepoint: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE users SET is_platform_admin = TRUE WHERE id = 112`); err == nil {
		return fmt.Errorf("member promoted itself to Platform administrator")
	}
	if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT reject_privilege_escalation`); err != nil {
		return fmt.Errorf("recover privilege-escalation check: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.user_id', '101', true), set_config('app.network_id', '', true)`); err != nil {
		return fmt.Errorf("set Platform-administrator self-update context: %w", err)
	}
	result, err := tx.ExecContext(ctx, `UPDATE users SET email_verified_at = NOW() WHERE id = 101`)
	if err != nil {
		return fmt.Errorf("Platform administrator could not update its own verification state: %w", err)
	}
	updated, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read Platform-administrator self-update result: %w", err)
	}
	if updated != 1 {
		return fmt.Errorf("Platform-administrator self-update affected %d users, want 1", updated)
	}
	return nil
}

func verifyIntegrityConstraints(ctx context.Context, database *sql.DB) error {
	tx, err := database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin integrity check: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.is_platform_admin', 'true', true)`); err != nil {
		return fmt.Errorf("set integrity-check context: %w", err)
	}
	mustReject := func(name, query string, args ...any) error {
		if _, err := tx.ExecContext(ctx, `SAVEPOINT expected_integrity_failure`); err != nil {
			return fmt.Errorf("create %s savepoint: %w", name, err)
		}
		_, rejected := tx.ExecContext(ctx, query, args...)
		if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT expected_integrity_failure`); err != nil {
			return fmt.Errorf("recover %s check: %w", name, err)
		}
		if _, err := tx.ExecContext(ctx, `RELEASE SAVEPOINT expected_integrity_failure`); err != nil {
			return fmt.Errorf("release %s savepoint: %w", name, err)
		}
		if rejected == nil {
			return fmt.Errorf("schema accepted %s", name)
		}
		return nil
	}
	checks := []struct {
		name  string
		query string
	}{
		{"a Site URL without a scheme", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Missing scheme', 'missing.example.test')`},
		{"an uppercase Site URL host", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Uppercase host', 'https://Invalid.Example')`},
		{"an invalid IP Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Invalid IP', 'https://[2001:::1]')`},
		{"an unbracketed IPv6 Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Unbracketed IPv6', 'https://2001:db8::1')`},
		{"a noncanonical IPv4-mapped IPv6 Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'IPv4-mapped IPv6', 'https://[::ffff:192.168.1.1]')`},
		{"a noncanonical IPv4 Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Noncanonical IPv4', 'https://127.1')`},
		{"a public DNS HTTP Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Public HTTP', 'http://public.example.test')`},
		{"a globally routable IPv4 HTTP Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Public IPv4 HTTP', 'http://8.8.8.8')`},
		{"a globally routable IPv6 HTTP Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Public IPv6 HTTP', 'http://[2606:4700:4700::1111]')`},
		{"a scheme-default HTTPS port", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Default HTTPS port', 'https://default-port.example.test:443')`},
		{"a scheme-default HTTP port", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Default HTTP port', 'http://localhost:80')`},
		{"a leading-zero URL port", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Leading-zero port', 'http://localhost:08080')`},
		{"an inactive primary Site", `INSERT INTO sites (network_id, name, url, is_primary, status) VALUES (1, 'Inactive primary', 'https://inactive.example.test', TRUE, 'inactive')`},
		{"a Site URL path containing a backslash", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Backslash path', E'https://backslash.example.test/admin\\users')`},
		{"a Site URL path containing percent encoding", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Percent path', 'https://percent.example.test/admin%2Fusers')`},
		{"a Site URL path containing a control character", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Control path', 'https://control.example.test/admin/' || CHR(1))`},
		{"a Site URL path containing a dot segment", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Dot path', 'https://dot.example.test/admin/../users')`},
		{"a non-ASCII Site URL", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Non-ASCII path', 'https://unicode.example.test/সদস্য')`},
		{"a root Site URL with a trailing slash", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Trailing root slash', 'https://trailing.example.test/')`},
		{"a Site URL over 2,300 characters", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Oversized URL', 'https://length.example.test/' || REPEAT('a', 2300))`},
		{"a Site URL colliding with an alias", `INSERT INTO sites (network_id, name, url) VALUES (1, 'Alias collision', 'http://localhost')`},
		{"a URL alias colliding with a Site", `INSERT INTO site_meta (network_id, site_id, meta_key, value_kind, value_text) VALUES (1, 11, 'url_alias.collision', 'text', 'https://new.alumnicommons.com')`},
		{"an empty URL alias key", `INSERT INTO site_meta (network_id, site_id, meta_key, value_kind, value_text) VALUES (1, 11, 'url_alias.', 'text', 'https://empty-alias.example.test')`},
		{"a legacy hostname alias key", `INSERT INTO site_meta (network_id, site_id, meta_key, value_kind, value_text) VALUES (1, 11, 'hostname_alias.local', 'text', 'legacy.example.test')`},
		{"a non-E.164 global phone identity", `INSERT INTO users (email, phone, display_name) VALUES ('invalid-phone@example.test', '01700000000', 'Invalid phone')`},
		{"an already-expired session", `INSERT INTO user_session (user_id, token_hash, client_type, expires_at) VALUES (101, REPEAT('a', 64), 'mobile', NOW() - INTERVAL '1 second')`},
		{"an already-expired OTP", `INSERT INTO otp (purpose, channel_type, recipient, code_hash, expires_at) VALUES ('login', 'email', 'expired@example.test', REPEAT('b', 64), NOW() - INTERVAL '1 second')`},
		{"an archived package lifecycle state", `INSERT INTO packages (package_key, package_type, status) VALUES ('archived-package', 'module', 'archived')`},
		{"an asset with oversized alternative text", `INSERT INTO assets (network_id, site_id, uploaded_by_user_id, object_key, file_name, mime_type, size_bytes, checksum_sha256, alt_text) VALUES (1, 12, 101, 'oversized-alt', 'photo.png', 'image/png', 1, REPEAT('a', 64), REPEAT('x', 501))`},
		{"a reserved authority role override", `INSERT INTO roles (scope_type, role_key) VALUES ('platform', 'platform')`},
		{"a Network role without a Network", `INSERT INTO roles (scope_type, role_key) VALUES ('network', 'user')`},
		{"a Site role without a Site", `INSERT INTO roles (scope_type, network_id, role_key) VALUES ('site', 1, 'user')`},
		{"an unnamespaced capability key", `INSERT INTO role_capabilities (role_id, capability_key, capability_action, effect) VALUES (1, 'posts', 'read', TRUE)`},
		{"a malformed capability action", `INSERT INTO role_capabilities (role_id, capability_key, capability_action, effect) VALUES (1, 'core.posts', 'Publish!', TRUE)`},
		{"a Post excerpt over 1,000 characters", `INSERT INTO post (network_id, site_id, title, slug, excerpt) VALUES (1, 12, 'Oversized excerpt', 'oversized-excerpt', REPEAT('x', 1001))`},
		{"a Post body over 32,768 characters", `INSERT INTO post (network_id, site_id, title, slug, body_markdown) VALUES (1, 12, 'Oversized body', 'oversized-body', REPEAT('x', 32769))`},
	}
	for _, check := range checks {
		if err := mustReject(check.name, check.query); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO sites (network_id, name, url) VALUES
		(1, 'Public HTTPS Site', 'https://public.example.test:8443/community'),
		(1, 'Localhost HTTP Site', 'http://localhost:8080/community'),
		(1, 'Private IPv4 HTTP Site', 'http://192.168.10.20:8080/community'),
		(1, 'Unique-local IPv6 HTTP Site', 'http://[fd00::1]:8080/community')`); err != nil {
		return fmt.Errorf("insert canonical Site URL variants: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO users (id, email, phone, display_name) VALUES (9001, 'phone-one@example.test', '+8801700000000', 'Phone one')`); err != nil {
		return fmt.Errorf("insert valid global phone identity: %w", err)
	}
	if err := mustReject("a duplicate global phone identity", `INSERT INTO users (id, email, phone, display_name) VALUES (9002, 'phone-two@example.test', '+8801700000000', 'Phone two')`); err != nil {
		return err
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

		INSERT INTO users (id, email, display_name)
		SELECT 30000 + value,
		       'plan-user-' || LPAD(value::TEXT, 5, '0') || '@example.test',
		       'Plan User ' || LPAD(value::TEXT, 5, '0')
		FROM generate_series(1, 4096) AS value;

		INSERT INTO user_data (
			id, network_id, user_id, record_type, member_slug, role, status, joined_at
		)
		SELECT 40000 + value,
		       1,
		       30000 + value,
		       'membership',
		       'plan-user-' || LPAD(value::TEXT, 5, '0'),
		       'member',
		       'active',
		       NOW()
		FROM generate_series(1, 4096) AS value;

		INSERT INTO sites (id, network_id, name, url, is_primary)
		SELECT 20000 + value,
		       10000 + value,
		       'Plan Site ' || LPAD(value::TEXT, 5, '0'),
		       'https://plan-' || LPAD(value::TEXT, 5, '0') || '.example.test/community',
		       TRUE
		FROM generate_series(1, 4096) AS value;

		INSERT INTO site_meta (network_id, site_id, meta_key, value_kind, value_text)
		SELECT 10000 + value,
		       20000 + value,
		       'url_alias.plan',
		       'text',
		       'https://alias-' || LPAD(value::TEXT, 5, '0') || '.example.test/members'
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

		INSERT INTO assets (
			id, network_id, site_id, uploaded_by_user_id, object_key, file_name, mime_type, size_bytes, checksum_sha256
		)
		SELECT 70000 + value,
		       1,
		       12,
		       101,
		       'plans/' || value,
		       'plan-file-' || LPAD(value::TEXT, 5, '0') || '.pdf',
		       'application/pdf',
		       1024,
		       REPEAT('a', 64)
		FROM generate_series(1, 4096) AS value;

		INSERT INTO roles (id, scope_type, network_id, role_key)
		SELECT 50000 + value,
		       'network',
		       10000 + value,
		       'user'
		FROM generate_series(1, 4096) AS value;

		INSERT INTO role_capabilities (
			id, role_id, capability_key, capability_action, effect
		)
		SELECT 60000 + value,
		       50000 + value,
		       'core.directory',
		       'read',
		       (value % 2 = 0)
		FROM generate_series(1, 4096) AS value;

		ANALYZE networks;
		ANALYZE sites;
		ANALYZE site_meta;
		ANALYZE user_session;
		ANALYZE users;
		ANALYZE user_data;
		ANALYZE otp;
		ANALYZE packages;
		ANALYZE setting;
		ANALYZE assets;
		ANALYZE roles;
		ANALYZE role_capabilities;`); err != nil {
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
			name:          "canonical tenant URL and path resolution",
			expectedIndex: "sites_resolution_idx",
			query: `SELECT site_id FROM active_site_resolution
				WHERE origin = 'https://plan-04096.example.test'
				  AND (path_prefix = '/' OR '/community/admin' = path_prefix OR '/community/admin' LIKE path_prefix || '/%')
				ORDER BY LENGTH(path_prefix) DESC LIMIT 1`,
		},
		{
			name:          "alias tenant URL and path resolution",
			expectedIndex: "site_meta_url_alias_resolution_idx",
			query: `SELECT site_id FROM active_site_resolution
				WHERE origin = 'https://alias-04096.example.test'
				  AND (path_prefix = '/' OR '/members/admin' = path_prefix OR '/members/admin' LIKE path_prefix || '/%')
				ORDER BY LENGTH(path_prefix) DESC LIMIT 1`,
		},
		{
			name:          "Site metadata parent lookup",
			expectedIndex: "site_meta_key_unique",
			query: `SELECT value_text FROM site_meta
				WHERE network_id = 14096 AND site_id = 24096
				  AND meta_key = 'url_alias.plan'`,
		},
		{
			name:          "admin Site hostname prefix search",
			expectedIndex: "sites_host_search_idx",
			query: `SELECT id FROM sites
				WHERE LOWER(site_url_host(url)) LIKE 'plan-04096%'
				ORDER BY id LIMIT 50`,
		},
		{
			name:          "exact canonical Site URL lookup",
			expectedIndex: "sites_url_unique",
			query: `SELECT id FROM sites
				WHERE url = 'https://plan-04096.example.test/community'`,
		},
		{
			name:          "opaque session resolution",
			expectedIndex: "user_session_token_unique",
			query: `SELECT user_id FROM user_session
				WHERE token_hash = '0000000000000000000000000000000000000000000000000000000000001000'
				  AND expires_at > NOW() AND revoked_at IS NULL`,
		},
		{
			name:          "Platform user prefix search",
			expectedIndex: "users_display_name_search_idx",
			query: `SELECT id FROM users
				WHERE LOWER(display_name) LIKE 'plan user 04096%'
				ORDER BY display_name, id LIMIT 50`,
		},
		{
			name:          "Network membership username prefix search",
			expectedIndex: "user_data_network_member_slug_search_idx",
			query: `SELECT id FROM user_data
				WHERE network_id = 1
				  AND record_type = 'membership'
				  AND LOWER(member_slug) LIKE 'plan-user-04096%'
				ORDER BY id LIMIT 50`,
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
			name:          "package lifecycle ancestor resolution",
			expectedIndex: "packages_scope_status_idx",
			query: `SELECT package_key, status FROM packages
				WHERE (network_id IS NULL AND site_id IS NULL)
				   OR (network_id = 14096 AND site_id IS NULL)
				   OR (network_id = 14096 AND site_id = 24096)
				ORDER BY package_key,
				         CASE WHEN site_id IS NOT NULL THEN 2 WHEN network_id IS NOT NULL THEN 1 ELSE 0 END`,
		},
		{
			name:          "package lifecycle descendant resolution",
			expectedIndex: "packages_scope_status_idx",
			query: `SELECT EXISTS (
				SELECT 1 FROM packages
				WHERE status = 'enabled'
				  AND package_key = ANY(ARRAY['plan-module-4096']::TEXT[])
				  AND network_id = 14096
				  AND site_id IS NOT NULL
			)`,
		},
		{
			name:          "Site-scoped setting resolution",
			expectedIndex: "setting_key_unique",
			query: `SELECT id FROM setting
				WHERE network_id = 14096 AND site_id = 24096
				  AND setting_key = 'plan.setting.4096'`,
		},
		{
			name:          "Site Media Library prefix search",
			expectedIndex: "assets_file_name_search_idx",
			query: `SELECT id FROM assets
				WHERE network_id = 1 AND site_id = 12
				  AND status = 'active'
				  AND LOWER(file_name) LIKE 'plan-file-04096%'
				ORDER BY id DESC LIMIT 50`,
		},
		{
			name:          "role policy ancestor resolution",
			expectedIndex: "roles_resolution_idx",
			query: `SELECT id FROM roles
				WHERE role_key = 'user'
				  AND (scope_type = 'platform'
				       OR (scope_type = 'network' AND network_id = 14096 AND site_id IS NULL))
				ORDER BY CASE scope_type WHEN 'platform' THEN 0 ELSE 1 END`,
		},
		{
			name:          "role capability resolution",
			expectedIndex: "role_capabilities_unique",
			query: `SELECT effect FROM role_capabilities
				WHERE role_id = 54096
				  AND capability_key = 'core.directory'
				  AND capability_action = 'read'`,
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
