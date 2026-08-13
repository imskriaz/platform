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

func TestConfiguredPlatformURLRequiresCanonicalRootURL(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name  string
		value string
		want  string
		valid bool
	}{
		{name: "public HTTPS", value: "https://platform.example.com", want: "https://platform.example.com", valid: true},
		{name: "local HTTP", value: "http://localhost:3000", want: "http://localhost:3000", valid: true},
		{name: "missing", value: ""},
		{name: "normalizable slash", value: "https://platform.example.com/"},
		{name: "normalizable host case", value: "https://Platform.Example.com"},
		{name: "path", value: "https://platform.example.com/admin"},
		{name: "public HTTP", value: "http://platform.example.com"},
	} {
		test := test
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			got, err := configuredPlatformURL(test.value)
			if (err == nil) != test.valid {
				t.Fatalf("configuredPlatformURL(%q) error = %v, valid = %v", test.value, err, test.valid)
			}
			if got != test.want {
				t.Fatalf("configuredPlatformURL(%q) = %q, want %q", test.value, got, test.want)
			}
		})
	}
}
