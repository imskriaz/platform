package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"

	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

func main() {
	if len(os.Args) != 2 {
		log.Fatal("usage: go run ./cmd/migrate <up|status|version|reset>")
	}
	databaseURL := os.Getenv("MIGRATION_DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("MIGRATION_DATABASE_URL is required; runtime DATABASE_URL is not accepted")
	}
	migrationsDirectory := os.Getenv("MIGRATIONS_DIR")
	if migrationsDirectory == "" {
		migrationsDirectory = "db/migrations"
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	database, err := sql.Open("pgx", databaseURL)
	if err != nil {
		log.Fatalf("open migration database: %v", err)
	}
	defer database.Close()
	if err := database.PingContext(ctx); err != nil {
		log.Fatalf("connect migration database: %v", err)
	}
	if err := goose.SetDialect("postgres"); err != nil {
		log.Fatalf("configure migration dialect: %v", err)
	}
	if err := runCommand(ctx, database, migrationsDirectory, os.Args[1]); err != nil {
		log.Fatal(err)
	}
}

func runCommand(ctx context.Context, database *sql.DB, migrationsDirectory, command string) error {
	switch command {
	case "up":
		if err := goose.UpContext(ctx, database, migrationsDirectory); err != nil {
			return fmt.Errorf("apply forward migrations: %w", err)
		}
		return nil
	case "status":
		if err := goose.StatusContext(ctx, database, migrationsDirectory); err != nil {
			return fmt.Errorf("read migration status: %w", err)
		}
		return nil
	case "version":
		version, err := goose.GetDBVersionContext(ctx, database)
		if err != nil {
			return fmt.Errorf("read migration version: %w", err)
		}
		fmt.Println(version)
		return nil
	case "reset":
		return resetDevelopmentDatabase(ctx, database, migrationsDirectory)
	default:
		return errors.New("migration command must be up, status, version, or reset")
	}
}

func resetDevelopmentDatabase(ctx context.Context, database *sql.DB, migrationsDirectory string) error {
	expectedDatabase := os.Getenv("DEVELOPMENT_RESET_DATABASE")
	if expectedDatabase == "" {
		return errors.New("DEVELOPMENT_RESET_DATABASE must name the exact database to reset")
	}
	var currentDatabase string
	if err := database.QueryRowContext(ctx, `SELECT current_database()`).Scan(&currentDatabase); err != nil {
		return fmt.Errorf("read current database: %w", err)
	}
	if currentDatabase != expectedDatabase {
		return fmt.Errorf("refusing reset: connected to %q, confirmation names %q", currentDatabase, expectedDatabase)
	}
	if currentDatabase == "postgres" || currentDatabase == "template0" || currentDatabase == "template1" {
		return fmt.Errorf("refusing to reset protected database %q", currentDatabase)
	}
	if _, err := database.ExecContext(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public`); err != nil {
		return fmt.Errorf("reset public schema: %w", err)
	}
	if err := goose.UpContext(ctx, database, migrationsDirectory); err != nil {
		return fmt.Errorf("rebuild development schema: %w", err)
	}
	seedPath := os.Getenv("SEED_FILE")
	if seedPath == "" {
		seedPath = "db/seeds/seed.sql"
	}
	seed, err := os.ReadFile(seedPath)
	if err != nil {
		return fmt.Errorf("read development seed: %w", err)
	}
	if _, err := database.ExecContext(ctx, string(seed)); err != nil {
		return fmt.Errorf("seed development database: %w", err)
	}
	fmt.Printf("Reset and seeded development database %s.\n", currentDatabase)
	return nil
}
