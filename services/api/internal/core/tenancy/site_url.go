package tenancy

import (
	"errors"
	"net"
	"net/url"
	"strconv"
	"strings"
)

const MaxSiteURLLength = 2300

var ErrInvalidSiteURL = errors.New("Site URL must be a canonical HTTP development or HTTPS public URL")

// SiteURL is the canonical address and its derived routing components.
// URL is the only durable Site address; the remaining values are derived.
type SiteURL struct {
	URL        string
	Origin     string
	PathPrefix string
	Scheme     string
	Hostname   string
	Authority  string
}

// NormalizeSiteURL accepts administrator input with or without a scheme and
// returns the canonical absolute value that may be persisted in sites.url.
func NormalizeSiteURL(raw string) (SiteURL, error) {
	return parseSiteURL(raw, true)
}

// ParseAbsoluteSiteURL validates an effective request or stored Site URL
// without inferring information that was not present at the trust boundary.
func ParseAbsoluteSiteURL(raw string) (SiteURL, error) {
	return parseSiteURL(raw, false)
}

func parseSiteURL(raw string, inferScheme bool) (SiteURL, error) {
	value := strings.TrimSpace(raw)
	if value == "" || len(value) > MaxSiteURLLength || containsNonURLASCII(value) || strings.Contains(value, "\\") {
		return SiteURL{}, ErrInvalidSiteURL
	}
	if !strings.Contains(value, "://") {
		if !inferScheme {
			return SiteURL{}, ErrInvalidSiteURL
		}
		relative, err := url.Parse("//" + value)
		if err != nil || relative.Host == "" || relative.User != nil {
			return SiteURL{}, ErrInvalidSiteURL
		}
		hostname, _, err := canonicalHost(relative.Hostname(), relative.Port())
		if err != nil {
			return SiteURL{}, err
		}
		scheme := "https"
		if IsDevelopmentHTTPHost(hostname) {
			scheme = "http"
		}
		value = scheme + "://" + value
	}

	parsed, err := url.Parse(value)
	if err != nil || parsed.Opaque != "" || parsed.Host == "" || parsed.User != nil ||
		parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" || parsed.RawPath != "" ||
		strings.Contains(parsed.EscapedPath(), "%") {
		return SiteURL{}, ErrInvalidSiteURL
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return SiteURL{}, ErrInvalidSiteURL
	}
	hostname, authority, err := canonicalHost(parsed.Hostname(), parsed.Port())
	if err != nil {
		return SiteURL{}, err
	}
	if scheme == "http" && !IsDevelopmentHTTPHost(hostname) {
		return SiteURL{}, ErrInvalidSiteURL
	}
	if (scheme == "https" && parsed.Port() == "443") || (scheme == "http" && parsed.Port() == "80") {
		authority = hostAuthority(hostname, "")
	}
	pathPrefix, err := canonicalSitePath(parsed.Path)
	if err != nil {
		return SiteURL{}, err
	}
	origin := scheme + "://" + authority
	canonicalURL := origin
	if pathPrefix != "/" {
		canonicalURL += pathPrefix
	}
	if len(canonicalURL) > MaxSiteURLLength {
		return SiteURL{}, ErrInvalidSiteURL
	}
	return SiteURL{
		URL: canonicalURL, Origin: origin, PathPrefix: pathPrefix,
		Scheme: scheme, Hostname: hostname, Authority: authority,
	}, nil
}

func canonicalHost(rawHostname, rawPort string) (string, string, error) {
	hostname := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(rawHostname), "."))
	if hostname == "" || strings.ContainsAny(hostname, "/\\") {
		return "", "", ErrInvalidSiteURL
	}
	if ip := net.ParseIP(hostname); ip != nil {
		hostname = ip.String()
	} else if !validDNSHostname(hostname) {
		return "", "", ErrInvalidSiteURL
	}
	if rawPort != "" {
		port, err := strconv.ParseUint(rawPort, 10, 16)
		if err != nil || port == 0 {
			return "", "", ErrInvalidSiteURL
		}
		rawPort = strconv.FormatUint(port, 10)
	}
	return hostname, hostAuthority(hostname, rawPort), nil
}

func hostAuthority(hostname, port string) string {
	if port != "" {
		return net.JoinHostPort(hostname, port)
	}
	if strings.Contains(hostname, ":") {
		return "[" + hostname + "]"
	}
	return hostname
}

func validDNSHostname(hostname string) bool {
	if len(hostname) > 253 {
		return false
	}
	for _, label := range strings.Split(hostname, ".") {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, character := range label {
			if (character < 'a' || character > 'z') && (character < '0' || character > '9') && character != '-' {
				return false
			}
		}
	}
	return true
}

func canonicalSitePath(raw string) (string, error) {
	if raw == "" || raw == "/" {
		return "/", nil
	}
	segments := strings.Split(raw, "/")
	normalized := make([]string, 0, len(segments))
	for _, segment := range segments {
		if segment == "" {
			continue
		}
		if segment == "." || segment == ".." || containsNonURLASCII(segment) {
			return "", ErrInvalidSiteURL
		}
		normalized = append(normalized, segment)
	}
	if len(normalized) == 0 {
		return "/", nil
	}
	return "/" + strings.Join(normalized, "/"), nil
}

func containsNonURLASCII(value string) bool {
	for _, character := range []byte(value) {
		if character < 0x20 || character > 0x7e {
			return true
		}
	}
	return false
}

// IsDevelopmentHTTPHost is the sole HTTP exception authority. It permits
// localhost names and non-global unicast development IP ranges only.
func IsDevelopmentHTTPHost(hostname string) bool {
	hostname = strings.ToLower(strings.TrimSuffix(strings.TrimSpace(hostname), "."))
	if hostname == "localhost" || strings.HasSuffix(hostname, ".localhost") {
		return true
	}
	ip := net.ParseIP(hostname)
	return ip != nil && (ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast())
}
