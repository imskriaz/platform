package users

import (
	"errors"
	"strings"
	"testing"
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
