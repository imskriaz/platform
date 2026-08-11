package database

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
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

	columns, err := readTableStructure(ctx, tx, tableName)
	if err != nil {
		return TableData{}, err
	}
	total, err := readTableRowCount(ctx, tx, tableName)
	if err != nil {
		return TableData{}, err
	}
	indexes, err := readTableIndexes(ctx, tx, tableName)
	if err != nil {
		return TableData{}, err
	}
	constraints, err := readTableConstraints(ctx, tx, tableName)
	if err != nil {
		return TableData{}, err
	}
	policies, err := readTablePolicies(ctx, tx, tableName)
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
	items, _, hasMore, _, _, err := collectQueryResult(rows, limit)
	if err != nil {
		return TableData{}, fmt.Errorf("%w: decode table rows: %v", ErrUnavailable, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return TableData{}, fmt.Errorf("%w: commit table read: %v", ErrUnavailable, err)
	}
	return TableData{
		TableName:   tableName,
		Columns:     columns,
		Indexes:     indexes,
		Constraints: constraints,
		Policies:    policies,
		Rows:        items,
		Page:        TablePage{Limit: limit, Offset: offset, Total: total, HasMore: hasMore},
	}, nil
}

func readTableStructure(ctx context.Context, tx pgx.Tx, tableName string) ([]TableColumn, error) {
	var exists bool
	if err := tx.QueryRow(ctx, `
		SELECT TRUE
		FROM pg_catalog.pg_class c
		JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relname = $1 AND c.relkind = 'r'`, tableName).Scan(&exists); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("%w: table does not exist", ErrInvalidInput)
		}
		return nil, fmt.Errorf("%w: read table catalogue: %v", ErrUnavailable, err)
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
		return nil, fmt.Errorf("%w: read table columns: %v", ErrUnavailable, err)
	}
	defer rows.Close()
	columns := []TableColumn{}
	for rows.Next() {
		var column TableColumn
		if err := rows.Scan(&column.Name, &column.DataType, &column.Nullable, &column.PrimaryKey, &column.Default); err != nil {
			return nil, err
		}
		columns = append(columns, column)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return columns, nil
}

func readTableRowCount(ctx context.Context, tx pgx.Tx, tableName string) (int64, error) {
	query := fmt.Sprintf("SELECT COUNT(*)::BIGINT FROM %s", pgx.Identifier{"public", tableName}.Sanitize())
	var total int64
	if err := tx.QueryRow(ctx, query).Scan(&total); err != nil {
		return 0, fmt.Errorf("%w: count table rows: %v", ErrUnavailable, err)
	}
	return total, nil
}

func readTableIndexes(ctx context.Context, tx pgx.Tx, tableName string) ([]TableIndex, error) {
	rows, err := tx.Query(ctx, `
		SELECT index_class.relname,
		       pg_catalog.pg_get_indexdef(index_row.indexrelid),
		       index_row.indisunique,
		       index_row.indisprimary,
		       index_row.indisvalid,
		       pg_catalog.pg_relation_size(index_row.indexrelid)::BIGINT
		FROM pg_catalog.pg_index index_row
		JOIN pg_catalog.pg_class table_class ON table_class.oid = index_row.indrelid
		JOIN pg_catalog.pg_namespace namespace ON namespace.oid = table_class.relnamespace
		JOIN pg_catalog.pg_class index_class ON index_class.oid = index_row.indexrelid
		WHERE namespace.nspname = 'public' AND table_class.relname = $1
		ORDER BY index_row.indisprimary DESC, index_class.relname`, tableName)
	if err != nil {
		return nil, fmt.Errorf("%w: read table indexes: %v", ErrUnavailable, err)
	}
	defer rows.Close()
	items := []TableIndex{}
	for rows.Next() {
		var item TableIndex
		if err := rows.Scan(&item.Name, &item.Definition, &item.Unique, &item.Primary, &item.Valid, &item.SizeBytes); err != nil {
			return nil, fmt.Errorf("%w: decode table index: %v", ErrUnavailable, err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("%w: read table indexes: %v", ErrUnavailable, err)
	}
	return items, nil
}

func readTableConstraints(ctx context.Context, tx pgx.Tx, tableName string) ([]TableConstraint, error) {
	rows, err := tx.Query(ctx, `
		SELECT constraint_row.conname,
		       CASE constraint_row.contype
		           WHEN 'p' THEN 'PRIMARY KEY'
		           WHEN 'f' THEN 'FOREIGN KEY'
		           WHEN 'u' THEN 'UNIQUE'
		           WHEN 'c' THEN 'CHECK'
		           WHEN 'x' THEN 'EXCLUSION'
		           ELSE constraint_row.contype::TEXT
		       END,
		       pg_catalog.pg_get_constraintdef(constraint_row.oid, true)
		FROM pg_catalog.pg_constraint constraint_row
		JOIN pg_catalog.pg_class table_class ON table_class.oid = constraint_row.conrelid
		JOIN pg_catalog.pg_namespace namespace ON namespace.oid = table_class.relnamespace
		WHERE namespace.nspname = 'public' AND table_class.relname = $1
		ORDER BY constraint_row.contype, constraint_row.conname`, tableName)
	if err != nil {
		return nil, fmt.Errorf("%w: read table constraints: %v", ErrUnavailable, err)
	}
	defer rows.Close()
	items := []TableConstraint{}
	for rows.Next() {
		var item TableConstraint
		if err := rows.Scan(&item.Name, &item.Type, &item.Definition); err != nil {
			return nil, fmt.Errorf("%w: decode table constraint: %v", ErrUnavailable, err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("%w: read table constraints: %v", ErrUnavailable, err)
	}
	return items, nil
}

func readTablePolicies(ctx context.Context, tx pgx.Tx, tableName string) ([]TablePolicy, error) {
	rows, err := tx.Query(ctx, `
		SELECT policyname, cmd, roles, qual, with_check
		FROM pg_catalog.pg_policies
		WHERE schemaname = 'public' AND tablename = $1
		ORDER BY policyname`, tableName)
	if err != nil {
		return nil, fmt.Errorf("%w: read table policies: %v", ErrUnavailable, err)
	}
	defer rows.Close()
	items := []TablePolicy{}
	for rows.Next() {
		var item TablePolicy
		if err := rows.Scan(&item.Name, &item.Command, &item.Roles, &item.Using, &item.WithCheck); err != nil {
			return nil, fmt.Errorf("%w: decode table policy: %v", ErrUnavailable, err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("%w: read table policies: %v", ErrUnavailable, err)
	}
	return items, nil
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
	started := time.Now()
	connection, err := s.pool.Acquire(ctx)
	if err != nil {
		return QueryResult{}, fmt.Errorf("%w: acquire isolated query connection: %v", ErrUnavailable, err)
	}
	defer closeManagedConnection(connection)
	tx, err := connection.Begin(ctx)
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
	items, columns, truncated, command, affectedRows, err := collectQueryResult(rows, maxManagedRows)
	if err != nil {
		return QueryResult{}, fmt.Errorf("%w: %v", ErrInvalidInput, err)
	}
	if command == "" {
		command = strings.ToUpper(strings.Fields(statement)[0])
	}
	hash := sha256.Sum256([]byte(statement))
	executionID := hex.EncodeToString(hash[:8])
	rowCount := int64(len(items))
	if len(columns) == 0 {
		rowCount = affectedRows
	}
	result := QueryResult{
		Columns: columns, Rows: items, RowCount: rowCount, Command: command,
		DurationMS: time.Since(started).Milliseconds(), Truncated: truncated, ExecutionID: executionID,
	}
	if err := tx.Commit(ctx); err != nil {
		return QueryResult{}, fmt.Errorf("%w: commit database query: %v", ErrUnavailable, err)
	}
	return result, nil
}

// Manual SQL may invoke session-level PostgreSQL functions even when its first
// statement is allowed. The physical connection is therefore never returned
// to the application pool after user-controlled SQL has run.
func closeManagedConnection(connection *pgxpool.Conn) {
	if connection == nil {
		return
	}
	physical := connection.Hijack()
	closeContext, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = physical.Close(closeContext)
}

func validateManagementScope(service *Service, tenant tenancy.TenantContext) error {
	if tenant.Scope != "platform" || tenant.UserID == "" {
		return ErrInvalidScope
	}
	if service == nil || service.pool == nil {
		return ErrUnavailable
	}
	return nil
}

func validateManagedStatement(statement string) error {
	if err := rejectAdditionalStatements(statement); err != nil {
		return err
	}
	first, err := managedStatementKeyword(statement)
	if err != nil {
		return err
	}
	switch first {
	case "SELECT", "WITH", "VALUES", "SHOW", "EXPLAIN", "ANALYZE", "INSERT", "UPDATE", "DELETE", "MERGE":
		return nil
	default:
		return fmt.Errorf(
			"%w: statement type %s is not supported; use a query, bounded data change, EXPLAIN, or ANALYZE",
			ErrInvalidInput,
			first,
		)
	}
}

func rejectAdditionalStatements(statement string) error {
	for index := 0; index < len(statement); index++ {
		switch statement[index] {
		case '\'':
			index = skipSQLQuoted(statement, index, '\'')
		case '"':
			index = skipSQLQuoted(statement, index, '"')
		case '-':
			if index+1 < len(statement) && statement[index+1] == '-' {
				index = skipSQLLineComment(statement, index+2)
			}
		case '/':
			if index+1 < len(statement) && statement[index+1] == '*' {
				end, ok := skipSQLBlockComment(statement, index)
				if !ok {
					return fmt.Errorf("%w: unterminated SQL comment", ErrInvalidInput)
				}
				index = end
			}
		case '$':
			if delimiter, ok := dollarQuoteDelimiter(statement[index:]); ok {
				closing := strings.Index(statement[index+len(delimiter):], delimiter)
				if closing < 0 {
					return fmt.Errorf("%w: unterminated dollar-quoted value", ErrInvalidInput)
				}
				index += len(delimiter) + closing + len(delimiter) - 1
			}
		case ';':
			if !onlySQLTrivia(statement[index+1:]) {
				return fmt.Errorf("%w: exactly one SQL statement is allowed", ErrInvalidInput)
			}
			return nil
		}
	}
	return nil
}

func skipSQLQuoted(statement string, start int, quote byte) int {
	for index := start + 1; index < len(statement); index++ {
		if statement[index] == '\\' && quote == '\'' && index+1 < len(statement) {
			index++
			continue
		}
		if statement[index] != quote {
			continue
		}
		if index+1 < len(statement) && statement[index+1] == quote {
			index++
			continue
		}
		return index
	}
	return len(statement) - 1
}

func skipSQLLineComment(statement string, start int) int {
	if newline := strings.IndexByte(statement[start:], '\n'); newline >= 0 {
		return start + newline
	}
	return len(statement) - 1
}

func skipSQLBlockComment(statement string, start int) (int, bool) {
	depth := 1
	for index := start + 2; index+1 < len(statement); index++ {
		switch statement[index : index+2] {
		case "/*":
			depth++
			index++
		case "*/":
			depth--
			if depth == 0 {
				return index + 1, true
			}
			index++
		}
	}
	return len(statement) - 1, false
}

func dollarQuoteDelimiter(value string) (string, bool) {
	if len(value) < 2 || value[0] != '$' {
		return "", false
	}
	end := strings.IndexByte(value[1:], '$')
	if end < 0 {
		return "", false
	}
	end++
	tag := value[1:end]
	for index, character := range tag {
		if !(character == '_' || character >= 'a' && character <= 'z' ||
			character >= 'A' && character <= 'Z' || index > 0 && character >= '0' && character <= '9') {
			return "", false
		}
	}
	return value[:end+1], true
}

func onlySQLTrivia(value string) bool {
	for index := 0; index < len(value); {
		switch {
		case value[index] == ' ' || value[index] == '\t' || value[index] == '\r' || value[index] == '\n':
			index++
		case index+1 < len(value) && value[index:index+2] == "--":
			index = skipSQLLineComment(value, index+2) + 1
		case index+1 < len(value) && value[index:index+2] == "/*":
			end, ok := skipSQLBlockComment(value, index)
			if !ok {
				return false
			}
			index = end + 1
		default:
			return false
		}
	}
	return true
}

func managedStatementKeyword(statement string) (string, error) {
	remaining := strings.TrimSpace(statement)
	for {
		switch {
		case strings.HasPrefix(remaining, "--"):
			newline := strings.IndexByte(remaining, '\n')
			if newline < 0 {
				return "", fmt.Errorf("%w: sql is required", ErrInvalidInput)
			}
			remaining = strings.TrimSpace(remaining[newline+1:])
		case strings.HasPrefix(remaining, "/*"):
			end := strings.Index(remaining[2:], "*/")
			if end < 0 {
				return "", fmt.Errorf("%w: unterminated leading SQL comment", ErrInvalidInput)
			}
			remaining = strings.TrimSpace(remaining[end+4:])
		default:
			fields := strings.Fields(remaining)
			if len(fields) == 0 {
				return "", fmt.Errorf("%w: sql is required", ErrInvalidInput)
			}
			return strings.ToUpper(strings.Trim(fields[0], ";")), nil
		}
	}
}

func collectQueryResult(rows pgx.Rows, limit int) ([]map[string]any, []string, bool, string, int64, error) {
	fields := rows.FieldDescriptions()
	columns := uniqueColumnNames(fields)
	items := []map[string]any{}
	truncated := false
	for rows.Next() {
		if len(items) >= limit {
			truncated = true
			break
		}
		values, err := rows.Values()
		if err != nil {
			return nil, nil, false, "", 0, err
		}
		item := make(map[string]any, len(columns))
		for index, column := range columns {
			item[column] = databaseJSONValue(values[index])
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, nil, false, "", 0, err
	}
	rows.Close()
	commandTag := rows.CommandTag()
	return items, columns, truncated, commandTag.String(), commandTag.RowsAffected(), nil
}

func uniqueColumnNames(fields []pgconn.FieldDescription) []string {
	columns := make([]string, len(fields))
	used := make(map[string]struct{}, len(fields))
	for index, field := range fields {
		base := field.Name
		candidate := base
		for suffix := 2; ; suffix++ {
			if _, exists := used[candidate]; !exists {
				break
			}
			candidate = fmt.Sprintf("%s_%d", base, suffix)
		}
		columns[index] = candidate
		used[candidate] = struct{}{}
	}
	return columns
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
