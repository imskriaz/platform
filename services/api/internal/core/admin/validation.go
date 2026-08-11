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
	return input, nil
}

func normalizeCreateSite(input CreateSite) (CreateSite, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.DefaultLocale = strings.TrimSpace(input.DefaultLocale)
	if input.DefaultLocale == "" {
		input.DefaultLocale = "en"
	}
	if err := validatePositiveID(input.NetworkID, "network_id"); err != nil {
		return CreateSite{}, err
	}
	if err := validateName(input.Name); err != nil {
		return CreateSite{}, err
	}
	siteURL, err := tenancy.NormalizeSiteURL(input.URL)
	if err != nil {
		return CreateSite{}, invalid("url must be a safe Site URL")
	}
	input.URL = siteURL.URL
	if err := validateLocale(input.DefaultLocale); err != nil {
		return CreateSite{}, err
	}
	return input, nil
}

func normalizeUpdateSite(input UpdateSite) (UpdateSite, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.DefaultLocale = strings.TrimSpace(input.DefaultLocale)
	if err := validateName(input.Name); err != nil {
		return UpdateSite{}, err
	}
	siteURL, err := tenancy.NormalizeSiteURL(input.URL)
	if err != nil {
		return UpdateSite{}, invalid("url must be a safe Site URL")
	}
	input.URL = siteURL.URL
	if err := validateLocale(input.DefaultLocale); err != nil {
		return UpdateSite{}, err
	}
	input.Status = strings.TrimSpace(input.Status)
	if input.Status != "active" && input.Status != "inactive" && input.Status != "archived" {
		return UpdateSite{}, invalid("status must be active, inactive, or archived")
	}
	return input, nil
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
