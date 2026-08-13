package users

import (
	"crypto/rand"
	"encoding/hex"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	localePattern = regexp.MustCompile(`^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*$`)
	phonePattern  = regexp.MustCompile(`^\+[1-9][0-9]{1,14}$`)
)

func normalizePlatformUpdate(input UpdatePlatformUser) (UpdatePlatformUser, error) {
	input.DisplayName = strings.TrimSpace(input.DisplayName)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	input.Locale = strings.TrimSpace(input.Locale)
	input.Timezone = strings.TrimSpace(input.Timezone)
	if input.Phone != nil {
		phone := strings.TrimSpace(*input.Phone)
		if phone == "" {
			input.Phone = nil
		} else {
			input.Phone = &phone
		}
	}
	address, err := mail.ParseAddress(input.Email)
	if utf8.RuneCountInString(input.DisplayName) < 1 || utf8.RuneCountInString(input.DisplayName) > 160 ||
		err != nil || address.Address != input.Email || utf8.RuneCountInString(input.Email) > 255 ||
		!validStatus(input.Status) || !localePattern.MatchString(input.Locale) || utf8.RuneCountInString(input.Locale) > 20 ||
		input.Timezone == "" || utf8.RuneCountInString(input.Timezone) > 64 {
		return UpdatePlatformUser{}, ErrInvalidInput
	}
	if _, err := time.LoadLocation(input.Timezone); err != nil {
		return UpdatePlatformUser{}, ErrInvalidInput
	}
	if input.Phone != nil && !phonePattern.MatchString(*input.Phone) {
		return UpdatePlatformUser{}, ErrInvalidInput
	}
	return input, nil
}

func validStatus(value string) bool {
	return value == "active" || value == "inactive" || value == "blocked"
}

func normalizeExpectedMemberSlug(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" || utf8.RuneCountInString(value) > 120 {
		return "", ErrInvalidInput
	}
	return value, nil
}

func newMemberSlug() (string, error) {
	bytes := make([]byte, 16)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return hex.EncodeToString(bytes), nil
}
