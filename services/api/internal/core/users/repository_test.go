package users

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

func TestNormalizeSearchBoundsAndEscapesPatternInput(t *testing.T) {
	got, err := normalizeSearch(` %_\ `)
	if err != nil || got != `\%\_\\` {
		t.Fatalf("normalizeSearch escaped value = %q", got)
	}
	if _, err := normalizeSearch(strings.Repeat("a", 101)); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("normalizeSearch oversized error = %v, want ErrInvalidInput", err)
	}
}

func TestNormalizePlatformUpdate(t *testing.T) {
	input, err := normalizePlatformUpdate(UpdatePlatformUser{
		DisplayName: "  Member Name  ", Email: "MEMBER@example.com", Status: "active",
		Locale: "en", Timezone: "Asia/Dhaka",
	})
	if err != nil {
		t.Fatal(err)
	}
	if input.DisplayName != "Member Name" || input.Email != "member@example.com" || input.Phone != nil {
		t.Fatalf("normalized input = %#v", input)
	}
	for _, mutate := range []func(*UpdatePlatformUser){
		func(value *UpdatePlatformUser) { value.Email = "not-an-email" },
		func(value *UpdatePlatformUser) { value.Status = "administrator" },
		func(value *UpdatePlatformUser) { value.Timezone = "Dhaka" },
		func(value *UpdatePlatformUser) { phone := "01234"; value.Phone = &phone },
	} {
		invalid := input
		mutate(&invalid)
		if _, err := normalizePlatformUpdate(invalid); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("invalid input %#v error = %v", invalid, err)
		}
	}
}

func TestMemberSlugGenerationIsOpaqueAndRandom(t *testing.T) {
	first, err := newMemberSlug()
	if err != nil {
		t.Fatal(err)
	}
	second, err := newMemberSlug()
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`^[0-9a-f]{32}$`).MatchString(first) || first == second {
		t.Fatalf("generated member slugs = %q and %q", first, second)
	}
}

func TestNetworkAdminListRejectsInvalidRoleProjectionBeforeDatabaseAccess(t *testing.T) {
	repository := &Repository{}
	tenant := tenancy.TenantContext{NetworkID: "7", SiteID: "9"}
	for _, test := range []struct {
		name        string
		scope       string
		defaultRole roles.RoleKey
	}{
		{name: "unknown scope", scope: "platform", defaultRole: roles.RoleUser},
		{name: "Guest default", scope: "network", defaultRole: roles.RoleGuest},
		{name: "protected default", scope: "site", defaultRole: roles.RoleAdmin},
	} {
		t.Run(test.name, func(t *testing.T) {
			_, err := repository.ListNetworkAdmin(
				context.Background(), tenant, pagination.Input{}, "", test.scope, test.defaultRole,
			)
			if !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("error = %v, want ErrInvalidInput", err)
			}
		})
	}
}

func TestValidateUserID(t *testing.T) {
	for _, value := range []string{"", "0", "-1", "1.5", "user"} {
		if err := validateUserID(value); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("validateUserID(%q) = %v, want ErrInvalidInput", value, err)
		}
	}
	if err := validateUserID("42"); err != nil {
		t.Fatalf("validateUserID(42) = %v", err)
	}
}
