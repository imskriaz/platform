package platformdb

import (
	"errors"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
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
		"COPY account TO STDOUT", "PREPARE lookup AS SELECT 1", "EXECUTE lookup", "VACUUM account",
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
		"SELECT id FROM account LIMIT 1",
		"UPDATE site SET status = 'active' WHERE false",
		"WITH sample AS (SELECT 1) SELECT * FROM sample",
	} {
		if err := validateManagedStatement(statement); err != nil {
			t.Fatalf("validateManagedStatement(%q) = %v", statement, err)
		}
	}
}

func TestTableSummariesPreserveTypedCatalogValues(t *testing.T) {
	items := tableSummaries([]dbgen.ListPlatformTenantTablesRow{{
		TableName: "membership", RlsEnabled: true, RlsForced: true,
		PolicyCount: 2, EstimatedRows: 800, EstimatedBytes: 65536,
	}})
	if len(items) != 1 || items[0].TableName != "membership" || !items[0].RlsForced || items[0].EstimatedBytes != 65536 {
		t.Fatalf("table summaries = %+v", items)
	}
}
