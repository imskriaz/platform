package httpinput

import "testing"

func TestDecodeJSONAcceptsOneDeclaredObject(t *testing.T) {
	var value struct {
		Name string `json:"name"`
	}
	if err := DecodeJSON([]byte(`{"name":"Network"}`), &value); err != nil {
		t.Fatalf("DecodeJSON: %v", err)
	}
	if value.Name != "Network" {
		t.Fatalf("name = %q, want Network", value.Name)
	}
}

func TestDecodeJSONRejectsAmbiguousBodies(t *testing.T) {
	for _, body := range []string{
		`{"name":"Network","extra":true}`,
		`{"name":"Network"} {"name":"Second"}`,
		``,
	} {
		var value struct {
			Name string `json:"name"`
		}
		if err := DecodeJSON([]byte(body), &value); err == nil {
			t.Fatalf("DecodeJSON accepted %q", body)
		}
	}
}
