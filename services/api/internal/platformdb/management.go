package platformdb

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
)

const (
	maxManagedRows = 500
	maxSQLBytes    = 100 * 1024
)

var databaseIdentifierPattern = regexp.MustCompile(`^[a-z_][a-z0-9_]*$`)

func (s *Service) GetTable(ctx context.Context, tenant tenancy.TenantContext, tableName string, input TableInput) (TableData, error) {
	if err := validateManagementScope(s, tenant); err != nil {
		return TableData{}, err
	}
	tableName = strings.TrimSpace(tableName)
	if !databaseIdentifierPattern.MatchString(tableName) {
		return TableData{}, fmt.Errorf("%w: invalid table name", ErrInvalidInput)
	}
	limit := input.Limit
	if limit <= 0 {
		limit = 100
	}
	if limit > maxManagedRows {
		limit = maxManagedRows
	}
	offset := input.Offset
	if offset < 0 {
		offset = 0
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return TableData{}, fmt.Errorf("%w: begin table read: %v", ErrUnavailable, err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, true); err != nil {
		return TableData{}, fmt.Errorf("%w: set Platform database context: %v", ErrUnavailable, err)
	}
	if _, err := tx.Exec(ctx, `SET LOCAL statement_timeout = '5s'`); err != nil {
		return TableData{}, fmt.Errorf("%w: set table timeout: %v", ErrUnavailable, err)
	}

	columns, estimatedTotal, err := readTableStructure(ctx, tx, tableName)
	if err != nil {
		return TableData{}, err
	}
	orderBy := "ctid"
	primaryColumns := make([]string, 0, len(columns))
	for _, column := range columns {
		if column.PrimaryKey {
			primaryColumns = append(primaryColumns, pgx.Identifier{column.Name}.Sanitize())
		}
	}
	if len(primaryColumns) > 0 {
		orderBy = strings.Join(primaryColumns, ", ")
	}
	query := fmt.Sprintf("SELECT * FROM %s ORDER BY %s LIMIT $1 OFFSET $2", pgx.Identifier{tableName}.Sanitize(), orderBy)
	rows, err := tx.Query(ctx, query, limit+1, offset)
	if err != nil {
		return TableData{}, fmt.Errorf("%w: read table rows: %v", ErrUnavailable, err)
	}
	items, _, hasMore, _, err := collectQueryResult(rows, limit)
	if err != nil {
		return TableData{}, fmt.Errorf("%w: decode table rows: %v", ErrUnavailable, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return TableData{}, fmt.Errorf("%w: commit table read: %v", ErrUnavailable, err)
	}
	return TableData{
		TableName: tableName,
		Columns:   columns,
		Rows:      items,
		Page:      TablePage{Limit: limit, Offset: offset, EstimatedTotal: estimatedTotal, HasMore: hasMore},
	}, nil
}

func readTableStructure(ctx context.Context, tx pgx.Tx, tableName string) ([]TableColumn, int64, error) {
	var estimatedTotal int64
	if err := tx.QueryRow(ctx, `
		SELECT c.reltuples::BIGINT
		FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relname = $1 AND c.relkind = 'r'`, tableName).Scan(&estimatedTotal); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, fmt.Errorf("%w: table does not exist", ErrInvalidInput)
		}
		return nil, 0, fmt.Errorf("%w: read table catalogue: %v", ErrUnavailable, err)
	}
	rows, err := tx.Query(ctx, `
		SELECT a.attname,
		       pg_catalog.format_type(a.atttypid, a.atttypmod),
		       NOT a.attnotnull AS nullable,
		       EXISTS (
		           SELECT 1 FROM pg_catalog.pg_index i
		           WHERE i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY(i.indkey)
		       ) AS primary_key,
		       pg_catalog.pg_get_expr(d.adbin, d.adrelid) AS default_value
		FROM pg_catalog.pg_attribute a
		JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
		WHERE n.nspname = 'public' AND c.relname = $1 AND a.attnum > 0 AND NOT a.attisdropped
		ORDER BY a.attnum`, tableName)
	if err != nil {
		return nil, 0, fmt.Errorf("%w: read table columns: %v", ErrUnavailable, err)
	}
	defer rows.Close()
	columns := []TableColumn{}
	for rows.Next() {
		var column TableColumn
		if err := rows.Scan(&column.Name, &column.DataType, &column.Nullable, &column.PrimaryKey, &column.Default); err != nil {
			return nil, 0, err
		}
		columns = append(columns, column)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return columns, estimatedTotal, nil
}

func (s *Service) Execute(ctx context.Context, tenant tenancy.TenantContext, input QueryInput) (QueryResult, error) {
	if err := validateManagementScope(s, tenant); err != nil {
		return QueryResult{}, err
	}
	statement := strings.TrimSpace(input.SQL)
	if statement == "" || len(statement) > maxSQLBytes {
		return QueryResult{}, fmt.Errorf("%w: sql must contain 1 to %d bytes", ErrInvalidInput, maxSQLBytes)
	}
	if err := validateManagedStatement(statement); err != nil {
		return QueryResult{}, err
	}
	actorID, err := strconv.ParseInt(tenant.AccountID, 10, 64)
	if err != nil || actorID < 1 {
		return QueryResult{}, ErrInvalidScope
	}

	started := time.Now()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return QueryResult{}, fmt.Errorf("%w: begin query: %v", ErrUnavailable, err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, true); err != nil {
		return QueryResult{}, fmt.Errorf("%w: set Platform database context: %v", ErrUnavailable, err)
	}
	if _, err := tx.Exec(ctx, `SET LOCAL statement_timeout = '10s'`); err != nil {
		return QueryResult{}, fmt.Errorf("%w: set statement timeout: %v", ErrUnavailable, err)
	}
	if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout = '2s'`); err != nil {
		return QueryResult{}, fmt.Errorf("%w: set lock timeout: %v", ErrUnavailable, err)
	}

	rows, err := tx.Query(ctx, statement)
	if err != nil {
		return QueryResult{}, fmt.Errorf("%w: %v", ErrInvalidInput, err)
	}
	items, columns, truncated, command, err := collectQueryResult(rows, maxManagedRows)
	if err != nil {
		return QueryResult{}, fmt.Errorf("%w: %v", ErrInvalidInput, err)
	}
	if command == "" {
		command = strings.ToUpper(strings.Fields(statement)[0])
	}
	hash := sha256.Sum256([]byte(statement))
	executionID := hex.EncodeToString(hash[:8])
	result := QueryResult{
		Columns: columns, Rows: items, RowCount: len(items), Command: command,
		DurationMS: time.Since(started).Milliseconds(), Truncated: truncated, ExecutionID: executionID,
	}
	audit := queryAudit{SHA256: hex.EncodeToString(hash[:]), Command: command, RowCount: result.RowCount, Truncated: truncated}
	if _, err := tx.Exec(ctx, `
		INSERT INTO audit_log (actor_account_id, action_key, subject_type, subject_id, correlation_id, after_json)
		VALUES ($1, 'database.query.executed', 'database', $2, $2, $3::JSONB)`, actorID, executionID, audit.JSON()); err != nil {
		return QueryResult{}, fmt.Errorf("%w: audit database query: %v", ErrUnavailable, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return QueryResult{}, fmt.Errorf("%w: commit database query: %v", ErrUnavailable, err)
	}
	return result, nil
}

func validateManagementScope(service *Service, tenant tenancy.TenantContext) error {
	if tenant.Scope != "platform" || tenant.AccountID == "" {
		return ErrInvalidScope
	}
	if service == nil || service.pool == nil {
		return ErrUnavailable
	}
	return nil
}

func validateManagedStatement(statement string) error {
	fields := strings.Fields(statement)
	if len(fields) == 0 {
		return fmt.Errorf("%w: sql is required", ErrInvalidInput)
	}
	first := strings.ToUpper(fields[0])
	switch first {
	case "BEGIN", "START", "COMMIT", "ROLLBACK", "SAVEPOINT", "RELEASE", "COPY", "PREPARE", "EXECUTE", "DEALLOCATE", "VACUUM":
		return fmt.Errorf("%w: transaction control, COPY, prepared statements, and VACUUM are not supported", ErrInvalidInput)
	default:
		return nil
	}
}

func collectQueryResult(rows pgx.Rows, limit int) ([]map[string]any, []string, bool, string, error) {
	fields := rows.FieldDescriptions()
	columns := make([]string, len(fields))
	for index, field := range fields {
		columns[index] = field.Name
	}
	items := []map[string]any{}
	truncated := false
	for rows.Next() {
		if len(items) >= limit {
			truncated = true
			break
		}
		values, err := rows.Values()
		if err != nil {
			return nil, nil, false, "", err
		}
		item := make(map[string]any, len(columns))
		for index, column := range columns {
			item[column] = databaseJSONValue(values[index])
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, nil, false, "", err
	}
	rows.Close()
	return items, columns, truncated, rows.CommandTag().String(), nil
}

func databaseJSONValue(value any) any {
	switch typed := value.(type) {
	case nil:
		return nil
	case time.Time:
		return typed.UTC().Format(time.RFC3339Nano)
	case []byte:
		if json.Valid(typed) {
			var decoded any
			if json.Unmarshal(typed, &decoded) == nil {
				return decoded
			}
		}
		return string(typed)
	default:
		if _, err := json.Marshal(typed); err == nil {
			return typed
		}
		return fmt.Sprint(typed)
	}
}
