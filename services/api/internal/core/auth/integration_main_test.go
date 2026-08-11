package auth

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

const authIntegrationDatabase = "alumnicommons_auth_test"

func TestMain(testingMain *testing.M) {
	if os.Getenv("TEST_DATABASE_URL") != "" {
		os.Exit(testingMain.Run())
	}
	adminURL := os.Getenv("AUTH_INTEGRATION_DATABASE_ADMIN_URL")
	runtimeURL := os.Getenv("AUTH_INTEGRATION_DATABASE_RUNTIME_URL")
	if adminURL == "" || runtimeURL == "" {
		os.Exit(testingMain.Run())
	}
	cleanup, err := provisionAuthIntegrationDatabase(adminURL, runtimeURL)
	if err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "provision authentication integration database: %v\n", err)
		os.Exit(1)
	}
	code := testingMain.Run()
	if err := cleanup(); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "remove authentication integration database: %v\n", err)
		if code == 0 {
			code = 1
		}
	}
	os.Exit(code)
}

func provisionAuthIntegrationDatabase(adminRaw, runtimeRaw string) (func() error, error) {
	adminMaintenanceURL, adminTestURL, err := databaseTestURLs(adminRaw)
	if err != nil {
		return nil, err
	}
	_, runtimeTestURL, err := databaseTestURLs(runtimeRaw)
	if err != nil {
		return nil, err
	}
	ctx := context.Background()
	maintenance, err := sql.Open("pgx", adminMaintenanceURL)
	if err != nil {
		return nil, err
	}
	cleanup := func() error {
		defer maintenance.Close()
		_, err := maintenance.ExecContext(
			context.Background(),
			"DROP DATABASE IF EXISTS "+authIntegrationDatabase+" WITH (FORCE)",
		)
		return err
	}
	if err := maintenance.PingContext(ctx); err != nil {
		maintenance.Close()
		return nil, err
	}
	if _, err := maintenance.ExecContext(
		ctx,
		"DROP DATABASE IF EXISTS "+authIntegrationDatabase+" WITH (FORCE)",
	); err != nil {
		maintenance.Close()
		return nil, err
	}
	if _, err := maintenance.ExecContext(ctx, "CREATE DATABASE "+authIntegrationDatabase); err != nil {
		maintenance.Close()
		return nil, err
	}
	database, err := sql.Open("pgx", adminTestURL)
	if err != nil {
		_ = cleanup()
		return nil, err
	}
	if err := goose.SetDialect("postgres"); err != nil {
		database.Close()
		_ = cleanup()
		return nil, err
	}
	if err := goose.UpContext(ctx, database, "../../../db/migrations"); err != nil {
		database.Close()
		_ = cleanup()
		return nil, err
	}
	seed, err := os.ReadFile("../../../db/seeds/seed.sql")
	if err != nil {
		database.Close()
		_ = cleanup()
		return nil, err
	}
	if _, err := database.ExecContext(ctx, string(seed)); err != nil {
		database.Close()
		_ = cleanup()
		return nil, err
	}
	if err := database.Close(); err != nil {
		_ = cleanup()
		return nil, err
	}
	if err := os.Setenv("TEST_DATABASE_URL", runtimeTestURL); err != nil {
		_ = cleanup()
		return nil, err
	}
	return cleanup, nil
}

func databaseTestURLs(raw string) (string, string, error) {
	parsed, err := url.Parse(raw)
	if err != nil {
		return "", "", err
	}
	if parsed.Scheme != "postgres" && parsed.Scheme != "postgresql" {
		return "", "", fmt.Errorf("database URL must use postgres or postgresql")
	}
	maintenance := *parsed
	maintenance.Path = "/postgres"
	testDatabase := *parsed
	testDatabase.Path = "/" + authIntegrationDatabase
	return maintenance.String(), testDatabase.String(), nil
}
