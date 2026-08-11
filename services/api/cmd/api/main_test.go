package main

import "testing"

func TestDatabasePoolConfigUsesConstrainedDefault(t *testing.T) {
	t.Parallel()
	config, err := databasePoolConfig("postgres://user:password@localhost:5432/database")
	if err != nil {
		t.Fatal(err)
	}
	if config.MaxConns != 8 {
		t.Fatalf("MaxConns = %d, want constrained default 8", config.MaxConns)
	}
}

func TestDatabasePoolConfigHonorsExplicitOperatorLimit(t *testing.T) {
	t.Parallel()
	for _, databaseURL := range []string{
		"postgres://user:password@localhost:5432/database?pool_max_conns=12",
		"host=localhost user=user password=password dbname=database pool_max_conns=12",
	} {
		config, err := databasePoolConfig(databaseURL)
		if err != nil {
			t.Fatal(err)
		}
		if config.MaxConns != 12 {
			t.Fatalf("MaxConns = %d, want explicit limit 12 for %q", config.MaxConns, databaseURL)
		}
	}
}

func TestDatabasePoolConfigRequiresURL(t *testing.T) {
	t.Parallel()
	if _, err := databasePoolConfig(""); err == nil {
		t.Fatal("empty DATABASE_URL was accepted")
	}
}
