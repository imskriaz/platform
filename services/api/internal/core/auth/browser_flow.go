package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	browserFlowCookieName = "alumnicommons_auth_flow"
	browserFlowTTL        = 5 * time.Minute
	browserHandoffTTL     = 60 * time.Second
	browserCallbackPath   = "/auth/callback"
)

var (
	ErrInvalidBrowserFlow  = errors.New("invalid browser authentication flow")
	ErrBrowserAccessDenied = errors.New("browser authentication target is not available to this user")
)

type browserFlow struct {
	Version      int    `json:"v"`
	ExpiresAt    int64  `json:"exp"`
	State        string `json:"state"`
	Verifier     string `json:"verifier"`
	ReturnPath   string `json:"return_path"`
	TargetURL    string `json:"target_url"`
	TargetOrigin string `json:"target_origin"`
	NetworkID    string `json:"network_id"`
	SiteID       string `json:"site_id"`
}

func normalizeOrigin(raw string) (string, error) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", errors.New("must be an absolute origin")
	}
	if parsed.User != nil || parsed.Path != "" || parsed.RawPath != "" ||
		parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", errors.New("must not contain credentials, a path, query, or fragment")
	}
	scheme := strings.ToLower(parsed.Scheme)
	hostname := strings.ToLower(parsed.Hostname())
	if hostname == "" {
		return "", errors.New("must contain a hostname")
	}
	if scheme != "https" && !(scheme == "http" && localDevelopmentHost(hostname)) {
		return "", errors.New("must use HTTPS except for localhost development")
	}
	host := hostname
	if port := parsed.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return "", errors.New("contains an invalid port")
		}
		host = net.JoinHostPort(hostname, port)
	}
	return scheme + "://" + host, nil
}

func localDevelopmentHost(hostname string) bool {
	return hostname == "localhost" || strings.HasSuffix(hostname, ".localhost")
}

func normalizeTargetURL(raw string) (string, string, string, error) {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return "", "", "", ErrInvalidBrowserFlow
	}
	if parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", "", "", ErrInvalidBrowserFlow
	}
	origin, err := normalizeOrigin(parsed.Scheme + "://" + parsed.Host)
	if err != nil {
		return "", "", "", ErrInvalidBrowserFlow
	}
	path := normalizeSiteBasePath(parsed.EscapedPath())
	if parsed.EscapedPath() != path {
		return "", "", "", ErrInvalidBrowserFlow
	}
	return origin + path, origin, path, nil
}

func normalizeSiteBasePath(raw string) string {
	if raw == "" || raw == "/" {
		return "/"
	}
	return strings.TrimSuffix(raw, "/")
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

func validFlowValue(value string) bool {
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
		!validFlowValue(flow.State) || !validFlowValue(flow.Verifier) {
		return browserFlow{}, ErrInvalidBrowserFlow
	}
	if _, err := safeLocalReturnPath(flow.ReturnPath); err != nil {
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
	if !found || !validFlowValue(secret) {
		return "", "", ErrInvalidBrowserFlow
	}
	parsed, err := strconv.ParseInt(id, 10, 64)
	if err != nil || parsed <= 0 {
		return "", "", ErrInvalidBrowserFlow
	}
	return fmt.Sprintf("%d", parsed), secret, nil
}
