package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestReadOpenAPIRoutes(t *testing.T) {
	temporaryDirectory := t.TempDir()
	filename := filepath.Join(temporaryDirectory, "openapi.yaml")
	contract := `openapi: 3.1.0
paths:
  /widgets:
    get:
      responses: {}
  /widgets/{widgetId}:
    put:
      responses: {}
components: {}
`
	if err := os.WriteFile(filename, []byte(contract), 0o600); err != nil {
		t.Fatal(err)
	}

	got, err := readOpenAPIRoutes(filename)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]struct{}{
		"GET /api/v1/widgets":            {},
		"PUT /api/v1/widgets/{widgetId}": {},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("routes = %#v, want %#v", got, want)
	}
}

func TestReadGoRoutesResolvesFiberGroupsAndParameters(t *testing.T) {
	temporaryDirectory := t.TempDir()
	source := `package example
import "github.com/gofiber/fiber/v3"
func Register(app *fiber.App) {
  admin := app.Group("/api/v1/admin")
  admin.Get("/widgets", handler)
  admin.Put("/widgets/:widgetId", handler)
}
func handler(c fiber.Ctx) error { return nil }
`
	if err := os.WriteFile(filepath.Join(temporaryDirectory, "routes.go"), []byte(source), 0o600); err != nil {
		t.Fatal(err)
	}

	got, err := readGoRoutes(temporaryDirectory)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]struct{}{
		"GET /api/v1/admin/widgets":            {},
		"PUT /api/v1/admin/widgets/{widgetId}": {},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("routes = %#v, want %#v", got, want)
	}
}

func TestRunReportsContractDrift(t *testing.T) {
	temporaryDirectory := t.TempDir()
	contract := `openapi: 3.1.0
paths:
  /widgets:
    get:
      responses: {}
components: {}
`
	if err := os.WriteFile(filepath.Join(temporaryDirectory, "openapi.yaml"), []byte(contract), 0o600); err != nil {
		t.Fatal(err)
	}
	sourceDirectory := filepath.Join(temporaryDirectory, "source")
	if err := os.Mkdir(sourceDirectory, 0o700); err != nil {
		t.Fatal(err)
	}
	source := `package example
func Register(app interface{ Post(string, ...any) }) { app.Post("/api/v1/widgets") }
`
	if err := os.WriteFile(filepath.Join(sourceDirectory, "routes.go"), []byte(source), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := run(filepath.Join(temporaryDirectory, "openapi.yaml"), sourceDirectory); err == nil {
		t.Fatal("run unexpectedly accepted route drift")
	}
}

func TestReadGoRoutesResolvesIndependentModuleRegistrationPrefixes(t *testing.T) {
	temporaryDirectory := t.TempDir()
	for _, module := range []string{"forms", "events"} {
		directory := filepath.Join(temporaryDirectory, module)
		if err := os.Mkdir(directory, 0o700); err != nil {
			t.Fatal(err)
		}
		source := `package ` + module + `
import "github.com/gofiber/fiber/v3"
type Registration struct { RoutePrefix string; RegisterRoutes func(fiber.Router) }
func Module() Registration {
  return Registration{RoutePrefix: "/api/v1/modules/` + module + `", RegisterRoutes: registerRoutes}
}
func registerRoutes(router fiber.Router) {
  router.Get("/records/:recordId", handler)
}
func handler(c fiber.Ctx) error { return nil }
`
		if err := os.WriteFile(filepath.Join(directory, "register.go"), []byte(source), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	got, err := readGoRoutes(temporaryDirectory)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]struct{}{
		"GET /api/v1/modules/events/records/{recordId}": {},
		"GET /api/v1/modules/forms/records/{recordId}":  {},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("routes = %#v, want %#v", got, want)
	}
}
