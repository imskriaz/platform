package auth

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestUserContractUsesCanonicalIdentityFields(t *testing.T) {
	encoded, err := json.Marshal(User{
		ID:          "101",
		Email:       "admin@example.com",
		DisplayName: "Platform Admin",
	})
	if err != nil {
		t.Fatal(err)
	}
	value := string(encoded)
	for _, field := range []string{`"id"`, `"email"`, `"display_name"`} {
		if !strings.Contains(value, field) {
			t.Fatalf("authentication user omits %s: %s", field, value)
		}
	}
	if strings.Contains(value, `"username"`) {
		t.Fatalf("authentication user exposes removed username: %s", value)
	}
}

func TestCredentialValidationIsBounded(t *testing.T) {
	t.Parallel()
	for _, value := range []string{
		"member@example.com",
		"member+mobile@example.com",
	} {
		if !validEmail(value) {
			t.Fatalf("validEmail(%q) = false", value)
		}
	}
	for _, value := range []string{
		"",
		"missing-at.example.com",
		"@example.com",
		"member@",
		"member@@example.com",
		"member\x00@example.com",
		strings.Repeat("a", 250) + "@example.com",
	} {
		if validEmail(value) {
			t.Fatalf("validEmail(%q) = true", value)
		}
	}

	token, err := generateToken()
	if err != nil {
		t.Fatal(err)
	}
	if !validOpaqueValue(token) {
		t.Fatalf("generated token is not valid: %q", token)
	}
	for _, value := range []string{"", "short", token + "x", strings.Repeat("!", 43)} {
		if validOpaqueValue(value) {
			t.Fatalf("validOpaqueValue(%q) = true", value)
		}
	}
}
