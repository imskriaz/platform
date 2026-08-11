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
