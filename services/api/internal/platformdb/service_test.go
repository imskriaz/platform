package platformdb

import (
	"context"
	"testing"
	"time"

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

func TestDatabaseSizeIsCachedForFiveMinutes(t *testing.T) {
	now := time.Date(2026, 8, 6, 0, 0, 0, 0, time.UTC)
	service := NewService(nil)
	service.now = func() time.Time { return now }
	reader := &fakeSizeReader{size: 4096}

	for range 2 {
		size, err := service.getDatabaseSize(context.Background(), reader)
		if err != nil || size != 4096 {
			t.Fatalf("getDatabaseSize() = %d, %v", size, err)
		}
	}
	if reader.calls != 1 {
		t.Fatalf("reader calls = %d, want 1", reader.calls)
	}

	now = now.Add(databaseSizeCacheTTL)
	reader.size = 8192
	size, err := service.getDatabaseSize(context.Background(), reader)
	if err != nil || size != 8192 || reader.calls != 2 {
		t.Fatalf("refreshed size = %d, calls = %d, err = %v", size, reader.calls, err)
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

type fakeSizeReader struct {
	size  int64
	calls int
}

func (f *fakeSizeReader) GetPlatformDatabaseSize(context.Context) (int64, error) {
	f.calls++
	return f.size, nil
}
