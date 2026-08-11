package database

import (
	"errors"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestNormalizeInputUsesDefaultsAndCapsLimits(t *testing.T) {
	page := normalizeInput(Input{MigrationLimit: -1, MigrationOffset: -2, TableLimit: 900, TableOffset: 7})
	if page.MigrationLimit != DefaultMigrationLimit || page.MigrationOffset != 0 {
		t.Fatalf("migration page = %+v", page)
	}
	if page.TableLimit != MaxPageLimit || page.TableOffset != 7 {
		t.Fatalf("table page = %+v", page)
	}
}

func TestValidateManagedStatementRejectsSessionBreakingCommands(t *testing.T) {
	for _, statement := range []string{
		"BEGIN", "start transaction", "COMMIT", "ROLLBACK", "SAVEPOINT before_change",
		"COPY users TO STDOUT", "PREPARE lookup AS SELECT 1", "EXECUTE lookup", "VACUUM users",
		"/* audit */ DROP TABLE users", "-- comment\nSET statement_timeout = 0", "CREATE TEMP TABLE flood (id int)",
		"SELECT 1; DROP TABLE users", "SELECT 1; -- hidden second statement\nDELETE FROM users",
	} {
		t.Run(statement, func(t *testing.T) {
			if err := validateManagedStatement(statement); !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("validateManagedStatement(%q) = %v, want ErrInvalidInput", statement, err)
			}
		})
	}
}

func TestValidateManagedStatementAllowsPlatformAdministrationQueries(t *testing.T) {
	for _, statement := range []string{
		"SELECT id FROM users LIMIT 1",
		"UPDATE site SET status = 'active' WHERE false",
		"WITH sample AS (SELECT 1) SELECT * FROM sample",
		"/* bounded */ ANALYZE users",
		"SELECT ';' AS value; -- one statement with a quoted semicolon",
		"SELECT $$; still a value$$; /* one statement */",
	} {
		if err := validateManagedStatement(statement); err != nil {
			t.Fatalf("validateManagedStatement(%q) = %v", statement, err)
		}
	}
}

func TestTableSummariesPreserveTypedCatalogValues(t *testing.T) {
	items := tableSummaries([]dbgen.ListPlatformTenantTablesRow{{
		TableName: "user_data", RlsEnabled: true, RlsForced: true,
		PolicyCount: 2, EstimatedBytes: 65536,
	}}, map[string]int64{"user_data": 800})
	if len(items) != 1 || items[0].TableName != "user_data" || !items[0].RLSForced || items[0].RowCount != 800 || items[0].EstimatedBytes != 65536 {
		t.Fatalf("table summaries = %+v", items)
	}
}

func TestTableRowCountQueryUsesParametersAndQuotedIdentifiers(t *testing.T) {
	query, arguments := tableRowCountQuery([]dbgen.ListPlatformTenantTablesRow{
		{TableName: "users"},
		{TableName: `table"name`},
	})
	if len(arguments) != 2 || arguments[0] != "users" || arguments[1] != `table"name` {
		t.Fatalf("arguments = %#v", arguments)
	}
	if !strings.Contains(query, `FROM "public"."users"`) || !strings.Contains(query, `FROM "public"."table""name"`) {
		t.Fatalf("query does not quote identifiers safely: %s", query)
	}
	if strings.Contains(query, `'users'`) || strings.Contains(query, `'table"name'`) {
		t.Fatalf("query interpolates table-name values: %s", query)
	}
}

func TestTableRowCountQueryHandlesEmptyPage(t *testing.T) {
	query, arguments := tableRowCountQuery(nil)
	if query != "" || len(arguments) != 0 {
		t.Fatalf("query = %q, arguments = %#v", query, arguments)
	}
}

func TestUniqueColumnNamesPreservesDuplicateQueryValues(t *testing.T) {
	fields := []pgconn.FieldDescription{
		{Name: "id"},
		{Name: "id"},
		{Name: "id_2"},
		{Name: "id"},
	}
	want := []string{"id", "id_2", "id_2_2", "id_3"}
	got := uniqueColumnNames(fields)
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("columns = %v, want %v", got, want)
	}
}
