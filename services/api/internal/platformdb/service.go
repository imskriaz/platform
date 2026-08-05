package platformdb

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/apicontract"
	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const databaseSizeCacheTTL = 5 * time.Minute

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

	sizeMu      sync.Mutex
	sizeBytes   int64
	sizeExpires time.Time
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{
		pool: pool,
		now:  func() time.Time { return time.Now().UTC() },
	}
}

func (s *Service) GetReport(ctx context.Context, tenant tenancy.TenantContext, input Input) (apicontract.PlatformDatabaseReport, error) {
	if tenant.Scope != "platform" || tenant.AccountID == "" {
		return apicontract.PlatformDatabaseReport{}, ErrInvalidScope
	}
	if s == nil || s.pool == nil {
		return apicontract.PlatformDatabaseReport{}, ErrUnavailable
	}

	page := normalizeInput(input)
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: begin read-only transaction: %v", ErrUnavailable, err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `SET LOCAL statement_timeout = '1s'`); err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: set query timeout: %v", ErrUnavailable, err)
	}

	queries := dbgen.New(tx)
	core, err := queries.GetPlatformDatabaseCore(ctx)
	if err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: read database core status: %v", ErrUnavailable, err)
	}
	databaseSize, err := s.getDatabaseSize(ctx, queries)
	if err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: read database size: %v", ErrUnavailable, err)
	}

	migrations, err := readMigrations(ctx, tx, page)
	if err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: read migration status: %v", ErrUnavailable, err)
	}
	rlsCoverage, err := queries.GetPlatformRLSCoverage(ctx)
	if err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: read RLS coverage: %v", ErrUnavailable, err)
	}
	tables, err := queries.ListPlatformTenantTables(ctx, dbgen.ListPlatformTenantTablesParams{
		PageLimit:  page.TableLimit,
		PageOffset: page.TableOffset,
	})
	if err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: read table summaries: %v", ErrUnavailable, err)
	}

	report := apicontract.PlatformDatabaseReport{
		PostgresVersion:   core.PostgresVersion,
		DatabaseName:      core.DatabaseName,
		DatabaseSizeBytes: databaseSize,
		CollectedAt:       s.now(),
		Connections: apicontract.DatabaseConnections{
			Used: core.ConnectionsUsed,
			Max:  core.MaxConnections,
		},
		Objects: apicontract.DatabaseObjects{
			TableCount: core.TableCount,
			IndexCount: core.IndexCount,
		},
		Migrations: migrations,
		Rls: apicontract.DatabaseRLS{
			TenantTableCount: rlsCoverage.TenantTableCount,
			ForcedTableCount: rlsCoverage.ForcedTableCount,
			Complete:         rlsCoverage.TenantTableCount == rlsCoverage.ForcedTableCount,
			Items:            tableSummaries(tables),
			Page: apicontract.PageInfo{
				Limit:  int(page.TableLimit),
				Offset: int(page.TableOffset),
				Total:  rlsCoverage.TenantTableCount,
			},
		},
	}

	if err := tx.Commit(ctx); err != nil {
		return apicontract.PlatformDatabaseReport{}, fmt.Errorf("%w: commit read-only transaction: %v", ErrUnavailable, err)
	}
	return report, nil
}

type databaseSizeReader interface {
	GetPlatformDatabaseSize(context.Context) (int64, error)
}

func (s *Service) getDatabaseSize(ctx context.Context, reader databaseSizeReader) (int64, error) {
	s.sizeMu.Lock()
	defer s.sizeMu.Unlock()

	now := s.now()
	if now.Before(s.sizeExpires) {
		return s.sizeBytes, nil
	}
	size, err := reader.GetPlatformDatabaseSize(ctx)
	if err != nil {
		return 0, err
	}
	s.sizeBytes = size
	s.sizeExpires = now.Add(databaseSizeCacheTTL)
	return size, nil
}

func readMigrations(ctx context.Context, tx pgx.Tx, page normalizedInput) (apicontract.DatabaseMigrations, error) {
	result := apicontract.DatabaseMigrations{
		Items: []apicontract.AppliedMigration{},
		Page:  apicontract.PageInfo{Limit: int(page.MigrationLimit), Offset: int(page.MigrationOffset)},
	}
	if err := tx.QueryRow(ctx, migrationSummaryQuery).Scan(&result.CurrentVersion, &result.AppliedCount); err != nil {
		return apicontract.DatabaseMigrations{}, err
	}
	result.Page.Total = result.AppliedCount

	rows, err := tx.Query(ctx, appliedMigrationsQuery, page.MigrationLimit, page.MigrationOffset)
	if err != nil {
		return apicontract.DatabaseMigrations{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var item apicontract.AppliedMigration
		if err := rows.Scan(&item.Version, &item.AppliedAt); err != nil {
			return apicontract.DatabaseMigrations{}, err
		}
		result.Items = append(result.Items, item)
	}
	if err := rows.Err(); err != nil {
		return apicontract.DatabaseMigrations{}, err
	}
	return result, nil
}

func tableSummaries(rows []dbgen.ListPlatformTenantTablesRow) []apicontract.DatabaseTableSummary {
	result := make([]apicontract.DatabaseTableSummary, 0, len(rows))
	for _, row := range rows {
		result = append(result, apicontract.DatabaseTableSummary{
			TableName:      row.TableName,
			RlsEnabled:     row.RlsEnabled,
			RlsForced:      row.RlsForced,
			PolicyCount:    row.PolicyCount,
			EstimatedRows:  row.EstimatedRows,
			EstimatedBytes: row.EstimatedBytes,
		})
	}
	return result
}
