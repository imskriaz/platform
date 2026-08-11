package users

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestDirectoryUserContractOmitsRemovedHeadline(t *testing.T) {
	encoded, err := json.Marshal(User{
		ID:          "111",
		NetworkID:   "1",
		Email:       "member@example.com",
		DisplayName: "Member",
		MemberSlug:  "member",
		Role:        "member",
		Status:      "active",
	})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(encoded), `"headline"`) {
		t.Fatalf("directory user exposes removed headline: %s", encoded)
	}
}
