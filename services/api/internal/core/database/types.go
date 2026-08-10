package database

import (
	"errors"
	"time"
)

var (
	ErrInvalidScope = errors.New("Platform database status requires Platform scope")
	ErrUnavailable  = errors.New("Platform database status is unavailable")
	ErrInvalidInput = errors.New("invalid Platform database input")
)

const (
	DefaultMigrationLimit int32 = 20
	DefaultTableLimit     int32 = 50
	MaxPageLimit          int32 = 100
)

type Input struct {
	MigrationLimit  int
	MigrationOffset int
	TableLimit      int
	TableOffset     int
}

type Page struct {
	Limit  int   `json:"limit"`
	Offset int   `json:"offset"`
	Total  int64 `json:"total"`
}

type AppliedMigration struct {
	Version   int64     `json:"version"`
	AppliedAt time.Time `json:"applied_at"`
}

type Migrations struct {
	CurrentVersion int64              `json:"current_version"`
	AppliedCount   int64              `json:"applied_count"`
	Items          []AppliedMigration `json:"items"`
	Page           Page               `json:"page"`
}

type Connections struct {
	Used int64 `json:"used"`
	Max  int64 `json:"max"`
}

type Objects struct {
	TableCount int64 `json:"table_count"`
	IndexCount int64 `json:"index_count"`
}

type TableSummary struct {
	TableName      string `json:"table_name"`
	RLSEnabled     bool   `json:"rls_enabled"`
	RLSForced      bool   `json:"rls_forced"`
	PolicyCount    int64  `json:"policy_count"`
	EstimatedRows  int64  `json:"estimated_rows"`
	EstimatedBytes int64  `json:"estimated_bytes"`
}

type RLS struct {
	TenantTableCount int64          `json:"tenant_table_count"`
	ForcedTableCount int64          `json:"forced_table_count"`
	Complete         bool           `json:"complete"`
	Items            []TableSummary `json:"items"`
	Page             Page           `json:"page"`
}

type Report struct {
	PostgresVersion string      `json:"postgres_version"`
	DatabaseName    string      `json:"database_name"`
	CollectedAt     time.Time   `json:"collected_at"`
	Connections     Connections `json:"connections"`
	Objects         Objects     `json:"objects"`
	Migrations      Migrations  `json:"migrations"`
	RLS             RLS         `json:"rls"`
}

type TableInput struct {
	Limit  int
	Offset int
}

type TableColumn struct {
	Name       string  `json:"name"`
	DataType   string  `json:"data_type"`
	Nullable   bool    `json:"nullable"`
	PrimaryKey bool    `json:"primary_key"`
	Default    *string `json:"default,omitempty"`
}

type TableData struct {
	TableName   string            `json:"table_name"`
	Columns     []TableColumn     `json:"columns"`
	Indexes     []TableIndex      `json:"indexes"`
	Constraints []TableConstraint `json:"constraints"`
	Policies    []TablePolicy     `json:"policies"`
	Rows        []map[string]any  `json:"rows"`
	Page        TablePage         `json:"page"`
}

type TableIndex struct {
	Name       string `json:"name"`
	Definition string `json:"definition"`
	Unique     bool   `json:"unique"`
	Primary    bool   `json:"primary"`
	Valid      bool   `json:"valid"`
	SizeBytes  int64  `json:"size_bytes"`
}

type TableConstraint struct {
	Name       string `json:"name"`
	Type       string `json:"type"`
	Definition string `json:"definition"`
}

type TablePolicy struct {
	Name      string   `json:"name"`
	Command   string   `json:"command"`
	Roles     []string `json:"roles"`
	Using     *string  `json:"using,omitempty"`
	WithCheck *string  `json:"with_check,omitempty"`
}

type TablePage struct {
	Limit          int   `json:"limit"`
	Offset         int   `json:"offset"`
	EstimatedTotal int64 `json:"estimated_total"`
	HasMore        bool  `json:"has_more"`
}

type QueryInput struct {
	SQL string `json:"sql"`
}

type QueryResult struct {
	Columns     []string         `json:"columns"`
	Rows        []map[string]any `json:"rows"`
	RowCount    int              `json:"row_count"`
	Command     string           `json:"command"`
	DurationMS  int64            `json:"duration_ms"`
	Truncated   bool             `json:"truncated"`
	ExecutionID string           `json:"execution_id"`
}

type normalizedInput struct {
	MigrationLimit  int32
	MigrationOffset int32
	TableLimit      int32
	TableOffset     int32
}

func normalizeInput(input Input) normalizedInput {
	return normalizedInput{
		MigrationLimit:  normalizeLimit(input.MigrationLimit, DefaultMigrationLimit),
		MigrationOffset: normalizeOffset(input.MigrationOffset),
		TableLimit:      normalizeLimit(input.TableLimit, DefaultTableLimit),
		TableOffset:     normalizeOffset(input.TableOffset),
	}
}

func normalizeLimit(value int, defaultValue int32) int32 {
	if value <= 0 {
		return defaultValue
	}
	if value > int(MaxPageLimit) {
		return MaxPageLimit
	}
	return int32(value)
}

func normalizeOffset(value int) int32 {
	if value <= 0 {
		return 0
	}
	if value > int(^uint32(0)>>1) {
		return int32(^uint32(0) >> 1)
	}
	return int32(value)
}
