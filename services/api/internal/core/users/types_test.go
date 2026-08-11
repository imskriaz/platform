package users

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestDirectoryUserContractOmitsPrivateAndRemovedFields(t *testing.T) {
	encoded, err := json.Marshal(User{
		ID:          "111",
		NetworkID:   "1",
		DisplayName: "Member",
		MemberSlug:  "member",
		Role:        "member",
		Status:      "active",
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{`"email"`, `"headline"`} {
		if strings.Contains(string(encoded), field) {
			t.Fatalf("directory user exposes %s: %s", field, encoded)
		}
	}
}
