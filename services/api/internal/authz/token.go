package authz

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
)

const (
	minimumBearerLength = 43 // 256 bits encoded as unpadded base64url.
	maximumBearerLength = 512
)

func ParseBearerHeader(header string) (token string, present bool, err error) {
	if strings.TrimSpace(header) == "" {
		return "", false, nil
	}
	parts := strings.Fields(header)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return "", true, fmt.Errorf("%w: expected a single Bearer credential", ErrInvalidToken)
	}
	token = parts[1]
	if len(token) < minimumBearerLength || len(token) > maximumBearerLength || !isToken68(token) {
		return "", true, fmt.Errorf("%w: token format is invalid", ErrInvalidToken)
	}
	return token, true, nil
}

func HashAccessToken(token string) string {
	digest := sha256.Sum256([]byte(token))
	return hex.EncodeToString(digest[:])
}

func isToken68(token string) bool {
	for _, r := range token {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') ||
			r == '-' || r == '.' || r == '_' || r == '~' || r == '+' || r == '/' || r == '=' {
			continue
		}
		return false
	}
	return true
}
