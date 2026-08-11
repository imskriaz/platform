package settings

import (
	"errors"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

var ErrInvalidInput = errors.New("platform_url must identify a canonical root Site URL")

// NormalizePlatformURL returns the canonical origin used to address the
// platform. It intentionally excludes paths and credentials because the value
// is the canonical Platform landing and navigation URL.
func NormalizePlatformURL(raw string) (string, error) {
	address, err := tenancy.NormalizeSiteURL(raw)
	if err != nil || address.PathPrefix != "/" || address.URL != address.Origin {
		return "", ErrInvalidInput
	}
	return address.URL, nil
}
