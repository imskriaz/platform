package database

import (
	"context"
	"fmt"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const migrationSummaryQuery = `SELECT COALESCE(MAX(version_id), 0)::BIGINT,
       COUNT(*)::BIGINT
FROM platform_applied_migration`

const appliedMigrationsQuery = `SELECT version_id::BIGINT, applied_at
FROM platform_applied_migration
ORDER BY version_id DESC
LIMIT $1 OFFSET $2`

type Service struct {
	pool *pgxpool.Pool
	now  func() time.Time
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{
		pool: pool,
		now:  func() time.Time { return time.Now().UTC() },
	}
}

func (s *Service) GetReport(ctx context.Context, tenant tenancy.TenantContext, input Input) (Report, error) {
	if tenant.Scope != "platform" || tenant.UserID == "" {
		return Report{}, ErrInvalidScope
	}
	if s == nil || s.pool == nil {
		return Report{}, ErrUnavailable
	}

	page := normalizeInput(input)
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return Report{}, fmt.Errorf("%w: begin read-only transaction: %v", ErrUnavailable, err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SET LOCAL statement_timeout = '1s'`); err != nil {
		return Report{}, fmt.Errorf("%w: set query timeout: %v", ErrUnavailable, err)
	}

	queries := dbgen.New(tx)
	core, err := queries.GetPlatformDatabaseCore(ctx)
	if err != nil {
		return Report{}, fmt.Errorf("%w: read database core status: %v", ErrUnavailable, err)
	}
	migrations, err := readMigrations(ctx, tx, page)
	if err != nil {
		return Report{}, fmt.Errorf("%w: read migration status: %v", ErrUnavailable, err)
	}
	rlsCoverage, err := queries.GetPlatformRLSCoverage(ctx)
	if err != nil {
		return Report{}, fmt.Errorf("%w: read RLS coverage: %v", ErrUnavailable, err)
	}
	tables, err := queries.ListPlatformTenantTables(ctx, dbgen.ListPlatformTenantTablesParams{
		PageLimit:  page.TableLimit,
		PageOffset: page.TableOffset,
	})
	if err != nil {
		return Report{}, fmt.Errorf("%w: read table summaries: %v", ErrUnavailable, err)
	}

	report := Report{
		PostgresVersion: core.PostgresVersion,
		DatabaseName:    core.DatabaseName,
		CollectedAt:     s.now(),
		Connections: Connections{
			Used: core.ConnectionsUsed,
			Max:  core.MaxConnections,
		},
		Objects: Objects{
			TableCount: core.TableCount,
			IndexCount: core.IndexCount,
		},
		Migrations: migrations,
		RLS: RLS{
			TenantTableCount: rlsCoverage.TenantTableCount,
			ForcedTableCount: rlsCoverage.ForcedTableCount,
			Complete:         rlsCoverage.TenantTableCount == rlsCoverage.ForcedTableCount,
			Items:            tableSummaries(tables),
			Page: Page{
				Limit:  int(page.TableLimit),
				Offset: int(page.TableOffset),
				Total:  rlsCoverage.TenantTableCount,
			},
		},
	}

	if err := tx.Commit(ctx); err != nil {
		return Report{}, fmt.Errorf("%w: commit read-only transaction: %v", ErrUnavailable, err)
	}
	return report, nil
}

func readMigrations(ctx context.Context, tx pgx.Tx, page normalizedInput) (Migrations, error) {
	result := Migrations{
		Items: []AppliedMigration{},
		Page:  Page{Limit: int(page.MigrationLimit), Offset: int(page.MigrationOffset)},
	}
	if err := tx.QueryRow(ctx, migrationSummaryQuery).Scan(&result.CurrentVersion, &result.AppliedCount); err != nil {
		return Migrations{}, err
	}
	result.Page.Total = result.AppliedCount

	rows, err := tx.Query(ctx, appliedMigrationsQuery, page.MigrationLimit, page.MigrationOffset)
	if err != nil {
		return Migrations{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var item AppliedMigration
		if err := rows.Scan(&item.Version, &item.AppliedAt); err != nil {
			return Migrations{}, err
		}
		result.Items = append(result.Items, item)
	}
	if err := rows.Err(); err != nil {
		return Migrations{}, err
	}
	return result, nil
}

func tableSummaries(rows []dbgen.ListPlatformTenantTablesRow) []TableSummary {
	result := make([]TableSummary, 0, len(rows))
	for _, row := range rows {
		result = append(result, TableSummary{
			TableName:      row.TableName,
			RLSEnabled:     row.RlsEnabled,
			RLSForced:      row.RlsForced,
			PolicyCount:    row.PolicyCount,
			EstimatedRows:  row.EstimatedRows,
			EstimatedBytes: row.EstimatedBytes,
		})
	}
	return result
}
