package platformdb

import (
	"encoding/json"
	"errors"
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
	TableName string           `json:"table_name"`
	Columns   []TableColumn    `json:"columns"`
	Rows      []map[string]any `json:"rows"`
	Page      TablePage        `json:"page"`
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

type queryAudit struct {
	SHA256    string `json:"sha256"`
	Command   string `json:"command"`
	RowCount  int    `json:"row_count"`
	Truncated bool   `json:"truncated"`
}

func (a queryAudit) JSON() []byte {
	value, _ := json.Marshal(a)
	return value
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
