package admin

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
)

var ErrInvalidInput = errors.New("invalid input")

func normalizeCreateNetwork(input CreateNetwork) (CreateNetwork, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.DefaultLocale = strings.TrimSpace(input.DefaultLocale)
	input.DefaultTimezone = strings.TrimSpace(input.DefaultTimezone)
	if input.DefaultLocale == "" {
		input.DefaultLocale = "en"
	}
	if input.DefaultTimezone == "" {
		input.DefaultTimezone = "UTC"
	}
	if err := validateName(input.Name); err != nil {
		return CreateNetwork{}, err
	}
	if err := validateLocale(input.DefaultLocale); err != nil {
		return CreateNetwork{}, err
	}
	if _, err := time.LoadLocation(input.DefaultTimezone); err != nil {
		return CreateNetwork{}, invalid("default_timezone is not recognized")
	}
	if len(input.DefaultTimezone) > 64 {
		return CreateNetwork{}, invalid("default_timezone must contain at most 64 characters")
	}
	root, err := normalizeSiteConfiguration(input.RootSite)
	if err != nil {
		return CreateNetwork{}, err
	}
	input.RootSite = root
	return input, nil
}

func normalizeCreateSite(input CreateSite) (CreateSite, error) {
	if err := validatePositiveID(input.NetworkID, "network_id"); err != nil {
		return CreateSite{}, err
	}
	configuration, err := normalizeSiteConfiguration(input.SiteConfiguration)
	if err != nil {
		return CreateSite{}, err
	}
	input.SiteConfiguration = configuration
	input.Status = strings.TrimSpace(input.Status)
	if err := validateSiteStatus(input.Status); err != nil {
		return CreateSite{}, err
	}
	return input, nil
}

func normalizeCreateNetworkSite(networkID string, input CreateNetworkSite) (CreateSite, error) {
	return normalizeCreateSite(CreateSite{
		NetworkID:         networkID,
		SiteConfiguration: input.SiteConfiguration,
		Status:            input.Status,
	})
}

func normalizeUpdateSite(input UpdateSite) (UpdateSite, error) {
	configuration, err := normalizeSiteConfiguration(input.SiteConfiguration)
	if err != nil {
		return UpdateSite{}, err
	}
	input.SiteConfiguration = configuration
	input.Status = strings.TrimSpace(input.Status)
	if err := validateSiteStatus(input.Status); err != nil {
		return UpdateSite{}, err
	}
	return input, nil
}

func normalizeUpdateNetworkSite(input UpdateNetworkSite) (UpdateNetworkSite, error) {
	configuration, err := normalizeSiteConfiguration(input.SiteConfiguration)
	if err != nil {
		return UpdateNetworkSite{}, err
	}
	input.SiteConfiguration = configuration
	input.Status = strings.TrimSpace(input.Status)
	if err := validateSiteStatus(input.Status); err != nil {
		return UpdateNetworkSite{}, err
	}
	return input, nil
}

func normalizeSiteConfiguration(input SiteConfiguration) (SiteConfiguration, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Tagline = strings.TrimSpace(input.Tagline)
	input.AdministrationEmail = strings.TrimSpace(input.AdministrationEmail)
	input.Locale = strings.TrimSpace(input.Locale)
	input.Timezone = strings.TrimSpace(input.Timezone)
	input.DateFormat = strings.TrimSpace(input.DateFormat)
	if err := validateName(input.Name); err != nil {
		return SiteConfiguration{}, err
	}
	canonical, err := tenancy.NormalizeSiteURL(input.URL)
	if err != nil {
		return SiteConfiguration{}, invalid("url must be a safe Site URL")
	}
	input.URL = canonical.URL
	if err := validateLocale(input.Locale); err != nil {
		return SiteConfiguration{}, err
	}
	if _, err := time.LoadLocation(input.Timezone); err != nil || len(input.Timezone) > 64 {
		return SiteConfiguration{}, invalid("timezone is not recognized")
	}
	if utf8.RuneCountInString(input.Tagline) > 240 {
		return SiteConfiguration{}, invalid("tagline must contain at most 240 characters")
	}
	if len(input.AdministrationEmail) > 320 || containsControl(input.AdministrationEmail) ||
		(input.AdministrationEmail != "" && (!strings.Contains(input.AdministrationEmail, "@") || strings.ContainsAny(input.AdministrationEmail, " <>\t\r\n"))) {
		return SiteConfiguration{}, invalid("administration_email must be a plain email address")
	}
	if input.DateFormat == "" || len(input.DateFormat) > 40 || containsControl(input.DateFormat) {
		return SiteConfiguration{}, invalid("date_format must contain 1 to 40 characters")
	}
	if input.IconAssetID != nil {
		trimmed := strings.TrimSpace(*input.IconAssetID)
		if err := validatePositiveID(trimmed, "icon_asset_id"); err != nil {
			return SiteConfiguration{}, err
		}
		input.IconAssetID = &trimmed
	}
	aliases := make([]string, 0, len(input.URLAliases))
	seen := map[string]struct{}{input.URL: {}}
	if len(input.URLAliases) > 20 {
		return SiteConfiguration{}, invalid("url_aliases must contain at most 20 addresses")
	}
	for _, rawAlias := range input.URLAliases {
		alias, err := tenancy.NormalizeSiteURL(rawAlias)
		if err != nil {
			return SiteConfiguration{}, invalid("url_aliases must contain safe Site URLs")
		}
		if _, duplicate := seen[alias.URL]; duplicate {
			return SiteConfiguration{}, invalid("url_aliases must be unique and different from url")
		}
		seen[alias.URL] = struct{}{}
		aliases = append(aliases, alias.URL)
	}
	input.URLAliases = aliases
	return input, nil
}

func validateSiteStatus(status string) error {
	if status != "active" && status != "inactive" && status != "archived" {
		return invalid("status must be active, inactive, or archived")
	}
	return nil
}

func validatePositiveID(value, name string) error {
	parsed, err := strconv.ParseInt(value, 10, 64)
	if err != nil || parsed <= 0 {
		return invalid(name + " must be a positive integer")
	}
	return nil
}

func validateName(name string) error {
	if name == "" || utf8.RuneCountInString(name) > 160 {
		return invalid("name must contain 1 to 160 characters")
	}
	return nil
}

func validateLocale(value string) error {
	if value == "" || len(value) > 20 || containsControl(value) || strings.ContainsAny(value, " \t\r\n") {
		return invalid("default_locale must contain 1 to 20 non-whitespace characters")
	}
	return nil
}

func containsControl(value string) bool {
	for _, character := range value {
		if character < 0x20 || character == 0x7f {
			return true
		}
	}
	return false
}

func invalid(message string) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, message)
}
