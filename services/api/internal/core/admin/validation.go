package admin

import (
	"errors"
	"fmt"
	"net"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

var ErrInvalidInput = errors.New("invalid input")

func normalizeCreateNetwork(input CreateNetwork) (CreateNetwork, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.DefaultLocale = strings.TrimSpace(input.DefaultLocale)
	input.DefaultTimezone = strings.TrimSpace(input.DefaultTimezone)
	if input.DefaultLocale == "" {
		input.DefaultLocale = "en"
	}
	if input.DefaultTimezone == "" {
		input.DefaultTimezone = "UTC"
	}
	if err := validateNameAndSlug(input.Name, input.Slug); err != nil {
		return CreateNetwork{}, err
	}
	if _, err := time.LoadLocation(input.DefaultTimezone); err != nil {
		return CreateNetwork{}, invalid("default_timezone is not recognized")
	}
	return input, nil
}

func normalizeCreateSite(input CreateSite) (CreateSite, error) {
	input.Name = strings.TrimSpace(input.Name)
	input.Slug = strings.ToLower(strings.TrimSpace(input.Slug))
	input.Hostname = normalizeHostname(input.Hostname)
	input.PathPrefix = normalizePath(input.PathPrefix)
	input.DefaultLocale = strings.TrimSpace(input.DefaultLocale)
	if input.DefaultLocale == "" {
		input.DefaultLocale = "en"
	}
	if err := validatePositiveID(input.NetworkID, "network_id"); err != nil {
		return CreateSite{}, err
	}
	if err := validateNameAndSlug(input.Name, input.Slug); err != nil {
		return CreateSite{}, err
	}
	if err := validateHostname(input.Hostname); err != nil {
		return CreateSite{}, err
	}
	if err := validatePath(input.PathPrefix); err != nil {
		return CreateSite{}, err
	}
	return input, nil
}

func normalizeUpdateSite(input UpdateSite) (UpdateSite, error) {
	created, err := normalizeCreateSite(CreateSite{
		NetworkID: input.NetworkID, Name: input.Name, Slug: input.Slug,
		Hostname: input.Hostname, PathPrefix: input.PathPrefix,
		DefaultLocale: input.DefaultLocale,
	})
	if err != nil {
		return UpdateSite{}, err
	}
	input.NetworkID = created.NetworkID
	input.Name = created.Name
	input.Slug = created.Slug
	input.Hostname = created.Hostname
	input.PathPrefix = created.PathPrefix
	input.DefaultLocale = created.DefaultLocale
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

func validateNameAndSlug(name, slug string) error {
	if name == "" || utf8.RuneCountInString(name) > 160 {
		return invalid("name must contain 1 to 160 characters")
	}
	if len(slug) == 0 || len(slug) > 100 {
		return invalid("slug must contain 1 to 100 characters")
	}
	for index, character := range slug {
		if (character >= 'a' && character <= 'z') ||
			(character >= '0' && character <= '9') ||
			(character == '-' && index > 0 && index < len(slug)-1) {
			continue
		}
		return invalid("slug must use lowercase letters, numbers, and single internal hyphens")
	}
	if strings.Contains(slug, "--") {
		return invalid("slug must not contain repeated hyphens")
	}
	return nil
}

func normalizeHostname(value string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(value)), ".")
}

func validateHostname(value string) error {
	if value == "localhost" || net.ParseIP(value) != nil {
		return nil
	}
	if len(value) == 0 || len(value) > 253 || !strings.Contains(value, ".") {
		return invalid("hostname must be a valid fully qualified hostname")
	}
	for _, label := range strings.Split(value, ".") {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return invalid("hostname contains an invalid label")
		}
		for _, character := range label {
			if (character >= 'a' && character <= 'z') ||
				(character >= '0' && character <= '9') || character == '-' {
				continue
			}
			return invalid("hostname contains an invalid character")
		}
	}
	return nil
}

func normalizePath(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return "/"
	}
	if value != "/" {
		value = strings.TrimSuffix(value, "/")
	}
	return value
}

func validatePath(value string) error {
	if len(value) > 2048 || !strings.HasPrefix(value, "/") ||
		strings.Contains(value, "//") || strings.ContainsAny(value, "?#") {
		return invalid("path_prefix must be a normalized absolute path")
	}
	return nil
}

func invalid(message string) error {
	return fmt.Errorf("%w: %s", ErrInvalidInput, message)
}
