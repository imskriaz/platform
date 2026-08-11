package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

const (
	browserFlowCookieName = "alumnicommons_auth_flow"
	browserFlowTTL        = 5 * time.Minute
	browserHandoffTTL     = 60 * time.Second
	browserHandoffLimit   = 10
	browserHandoffWindow  = time.Minute
	browserLoginPath      = "/login"
)

var (
	ErrInvalidBrowserFlow            = errors.New("invalid browser authentication flow")
	ErrBrowserAuthenticationRequired = errors.New("sign in on the source Site to continue")
	ErrBrowserAccessDenied           = errors.New("browser authentication target is not available to this user")
	ErrBrowserFlowThrottled          = errors.New("too many browser sign-in attempts; try again shortly")
)

type browserFlow struct {
	Version      int    `json:"v"`
	ExpiresAt    int64  `json:"exp"`
	State        string `json:"state"`
	Verifier     string `json:"verifier"`
	ReturnPath   string `json:"return_path"`
	SourceURL    string `json:"source_url"`
	TargetURL    string `json:"target_url"`
	TargetOrigin string `json:"target_origin"`
	NetworkID    string `json:"network_id"`
	SiteID       string `json:"site_id"`
}

func normalizeOrigin(raw string) (string, error) {
	address, err := tenancy.ParseAbsoluteSiteURL(raw)
	if err != nil || address.URL != address.Origin || address.PathPrefix != "/" {
		return "", errors.New("must be an absolute canonical origin")
	}
	return address.Origin, nil
}

func normalizeTargetURL(raw string) (string, string, string, error) {
	value := strings.TrimSpace(raw)
	if value == "" || len(value) > tenancy.MaxSiteURLLength {
		return "", "", "", ErrInvalidBrowserFlow
	}
	address, err := tenancy.ParseAbsoluteSiteURL(value)
	if err != nil || address.URL != value {
		return "", "", "", ErrInvalidBrowserFlow
	}
	return address.URL, address.Origin, address.PathPrefix, nil
}

func sitePath(basePath, suffix string) string {
	if basePath == "/" {
		return suffix
	}
	return basePath + suffix
}

func safeLocalReturnPath(raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value == "" {
		return "/", nil
	}
	if len(value) > 2048 || !strings.HasPrefix(value, "/") || strings.HasPrefix(value, "//") ||
		strings.Contains(value, "\\") || strings.Contains(value, "#") || containsASCIIControl(value) {
		return "", ErrInvalidBrowserFlow
	}
	parsed, err := url.ParseRequestURI(value)
	if err != nil || parsed.IsAbs() || parsed.Host != "" || parsed.Fragment != "" {
		return "", ErrInvalidBrowserFlow
	}
	return value, nil
}

func containsASCIIControl(value string) bool {
	for _, character := range []byte(value) {
		if character < 0x20 || character == 0x7f {
			return true
		}
	}
	return false
}

func pkceChallenge(verifier string) string {
	digest := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func validOpaqueValue(value string) bool {
	if len(value) != 43 {
		return false
	}
	decoded, err := base64.RawURLEncoding.DecodeString(value)
	return err == nil && len(decoded) == 32
}

func signBrowserFlow(flow browserFlow, key []byte) (string, error) {
	payload, err := json.Marshal(flow)
	if err != nil {
		return "", err
	}
	encoded := base64.RawURLEncoding.EncodeToString(payload)
	return encoded + "." + flowSignature(encoded, key), nil
}

func verifyBrowserFlow(value string, key []byte, now time.Time) (browserFlow, error) {
	var flow browserFlow
	parts := strings.Split(value, ".")
	if len(parts) != 2 || subtle.ConstantTimeCompare(
		[]byte(flowSignature(parts[0], key)),
		[]byte(parts[1]),
	) != 1 {
		return flow, ErrInvalidBrowserFlow
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil || json.Unmarshal(payload, &flow) != nil {
		return browserFlow{}, ErrInvalidBrowserFlow
	}
	if flow.Version != 1 || flow.ExpiresAt <= now.Unix() ||
		!validOpaqueValue(flow.State) || !validOpaqueValue(flow.Verifier) {
		return browserFlow{}, ErrInvalidBrowserFlow
	}
	if _, err := safeLocalReturnPath(flow.ReturnPath); err != nil {
		return browserFlow{}, ErrInvalidBrowserFlow
	}
	targetURL, targetOrigin, _, err := normalizeTargetURL(flow.TargetURL)
	if err != nil || targetURL != flow.TargetURL || targetOrigin != flow.TargetOrigin ||
		flow.NetworkID == "" || flow.SiteID == "" {
		return browserFlow{}, ErrInvalidBrowserFlow
	}
	if sourceURL, _, _, sourceErr := normalizeTargetURL(flow.SourceURL); sourceErr != nil || sourceURL != flow.SourceURL {
		return browserFlow{}, ErrInvalidBrowserFlow
	}
	return flow, nil
}

func flowSignature(payload string, key []byte) string {
	digest := hmac.New(sha256.New, key)
	_, _ = digest.Write([]byte("browser-flow\x00"))
	_, _ = digest.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(digest.Sum(nil))
}

func parseHandoffCode(value string) (string, string, error) {
	id, secret, found := strings.Cut(strings.TrimSpace(value), ".")
	if !found || !validOpaqueValue(secret) {
		return "", "", ErrInvalidBrowserFlow
	}
	parsed, err := strconv.ParseInt(id, 10, 64)
	if err != nil || parsed <= 0 {
		return "", "", ErrInvalidBrowserFlow
	}
	return fmt.Sprintf("%d", parsed), secret, nil
}
