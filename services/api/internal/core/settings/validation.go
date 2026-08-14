package settings

import (
	"errors"
	"net/mail"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

var ErrInvalidInput = errors.New("invalid settings input")

func NormalizeNetworkSettings(input UpdateNetworkSettings) (UpdateNetworkSettings, error) {
	input.NetworkName = strings.TrimSpace(input.NetworkName)
	input.Locale = strings.TrimSpace(input.Locale)
	input.Timezone = strings.TrimSpace(input.Timezone)
	if input.NetworkName == "" || utf8.RuneCountInString(input.NetworkName) > 160 {
		return UpdateNetworkSettings{}, ErrInvalidInput
	}
	if input.Locale == "" || len(input.Locale) > 20 || strings.ContainsAny(input.Locale, " \t\r\n") {
		return UpdateNetworkSettings{}, ErrInvalidInput
	}
	if input.Timezone == "" || len(input.Timezone) > 64 {
		return UpdateNetworkSettings{}, ErrInvalidInput
	}
	if _, err := time.LoadLocation(input.Timezone); err != nil {
		return UpdateNetworkSettings{}, ErrInvalidInput
	}
	return input, nil
}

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

func NormalizeSiteSettings(input UpdateSiteSettings) (UpdateSiteSettings, error) {
	input.SiteTitle = strings.TrimSpace(input.SiteTitle)
	input.Tagline = strings.TrimSpace(input.Tagline)
	input.AdministrationEmail = strings.TrimSpace(input.AdministrationEmail)
	input.PrimaryLocale = strings.TrimSpace(input.PrimaryLocale)
	input.Timezone = strings.TrimSpace(input.Timezone)
	input.DateFormat = strings.TrimSpace(input.DateFormat)
	if input.SiteTitle == "" || utf8.RuneCountInString(input.SiteTitle) > 160 {
		return UpdateSiteSettings{}, ErrInvalidInput
	}
	if utf8.RuneCountInString(input.Tagline) > 240 {
		return UpdateSiteSettings{}, ErrInvalidInput
	}
	if input.AdministrationEmail != "" {
		address, err := mail.ParseAddress(input.AdministrationEmail)
		if err != nil || address.Address != input.AdministrationEmail || len(input.AdministrationEmail) > 320 {
			return UpdateSiteSettings{}, ErrInvalidInput
		}
	}
	if input.PrimaryLocale == "" || len(input.PrimaryLocale) > 20 || strings.ContainsAny(input.PrimaryLocale, " \t\r\n") {
		return UpdateSiteSettings{}, ErrInvalidInput
	}
	if input.Timezone == "" || len(input.Timezone) > 64 {
		return UpdateSiteSettings{}, ErrInvalidInput
	}
	if _, err := time.LoadLocation(input.Timezone); err != nil {
		return UpdateSiteSettings{}, ErrInvalidInput
	}
	if input.DateFormat == "" || utf8.RuneCountInString(input.DateFormat) > 40 {
		return UpdateSiteSettings{}, ErrInvalidInput
	}
	if input.IconAssetID != nil {
		value := strings.TrimSpace(*input.IconAssetID)
		parsed, err := strconv.ParseInt(value, 10, 64)
		if err != nil || parsed <= 0 {
			return UpdateSiteSettings{}, ErrInvalidInput
		}
		input.IconAssetID = &value
	}
	return input, nil
}
