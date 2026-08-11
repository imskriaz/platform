package httpinput

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
)

// DecodeJSON accepts exactly one JSON value and rejects undeclared fields.
// Request size remains bounded by the HTTP server's global body limit.
func DecodeJSON(body []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		return errors.New("request body must contain exactly one JSON value")
	}
	return nil
}
