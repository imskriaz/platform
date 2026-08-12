package assets

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

const (
	MaxUploadBytes = 10 * 1024 * 1024
	maxFileRunes   = 255
	maxAltRunes    = 500
	maxSearchRunes = 120
)

var (
	ErrInvalidInput     = errors.New("invalid asset input")
	ErrUnsupportedFile  = errors.New("unsupported file type")
	ErrFileTooLarge     = errors.New("file is too large")
	ErrNotFound         = errors.New("asset not found")
	ErrRevisionConflict = errors.New("asset revision conflict")
	ErrInvalidState     = errors.New("invalid asset state")
	controlCharacters   = regexp.MustCompile(`[\x00-\x1f\x7f]`)
)

var allowedExtensions = map[string]string{
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".png":  "image/png",
	".gif":  "image/gif",
	".webp": "image/webp",
	".pdf":  "application/pdf",
	".txt":  "text/plain",
	".md":   "text/plain",
	".csv":  "text/csv",
	".zip":  "application/zip",
	".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}

func normalizeListInput(input ListInput) (ListInput, error) {
	if input.Kind == "" {
		input.Kind = KindAll
	}
	if input.Status == "" {
		input.Status = StatusActive
	}
	if input.Kind != KindAll && input.Kind != KindImage && input.Kind != KindFile {
		return ListInput{}, ErrInvalidInput
	}
	if input.Status != StatusActive && input.Status != StatusDeleted {
		return ListInput{}, ErrInvalidInput
	}
	input.Search = strings.TrimSpace(input.Search)
	if utf8.RuneCountInString(input.Search) > maxSearchRunes || controlCharacters.MatchString(input.Search) {
		return ListInput{}, ErrInvalidInput
	}
	input.Input = normalizePagination(input.Input)
	return input, nil
}

func normalizePagination(input pagination.Input) pagination.Input {
	if input.Limit <= 0 {
		input.Limit = 50
	}
	if input.Limit > 100 {
		input.Limit = 100
	}
	if input.Offset < 0 {
		input.Offset = 0
	}
	return input
}

func normalizeFileName(value string) (string, string, error) {
	value = strings.TrimSpace(value)
	if value == "" || !utf8.ValidString(value) || utf8.RuneCountInString(value) > maxFileRunes || controlCharacters.MatchString(value) {
		return "", "", ErrInvalidInput
	}
	if strings.ContainsAny(value, "/\\") {
		return "", "", ErrInvalidInput
	}
	if value == "." || value == ".." || strings.HasPrefix(value, ".") {
		return "", "", ErrInvalidInput
	}
	extension := strings.ToLower(filepath.Ext(value))
	expected, ok := allowedExtensions[extension]
	if !ok {
		return "", "", ErrUnsupportedFile
	}
	return value, expected, nil
}

func normalizeAltText(value string, kind Kind) (string, error) {
	value = strings.TrimSpace(value)
	if !utf8.ValidString(value) || utf8.RuneCountInString(value) > maxAltRunes || controlCharacters.MatchString(value) {
		return "", ErrInvalidInput
	}
	if kind != KindImage && value != "" {
		return "", ErrInvalidInput
	}
	return value, nil
}

func inspectUpload(input UploadInput) (UploadInput, string, Kind, error) {
	fileName, expectedType, err := normalizeFileName(input.FileName)
	if err != nil {
		return UploadInput{}, "", "", err
	}
	if input.Content == nil || input.SizeHint == 0 {
		return UploadInput{}, "", "", ErrInvalidInput
	}
	if input.SizeHint < 0 || input.SizeHint > MaxUploadBytes {
		return UploadInput{}, "", "", ErrFileTooLarge
	}
	head := make([]byte, 512)
	read, readErr := io.ReadFull(input.Content, head)
	if readErr != nil && !errors.Is(readErr, io.ErrUnexpectedEOF) {
		return UploadInput{}, "", "", ErrInvalidInput
	}
	head = head[:read]
	if len(head) == 0 {
		return UploadInput{}, "", "", ErrInvalidInput
	}
	detected := strings.ToLower(strings.TrimSpace(strings.Split(http.DetectContentType(head), ";")[0]))
	declared, _, _ := mime.ParseMediaType(input.DeclaredType)
	declared = strings.ToLower(declared)
	if !mimeMatches(expectedType, detected, declared) {
		return UploadInput{}, "", "", fmt.Errorf("%w: detected %s", ErrUnsupportedFile, detected)
	}
	kind := KindFile
	if strings.HasPrefix(expectedType, "image/") {
		kind = KindImage
	}
	altText, err := normalizeAltText(input.AltText, kind)
	if err != nil {
		return UploadInput{}, "", "", err
	}
	input.FileName = fileName
	input.AltText = altText
	input.Content = io.MultiReader(bytes.NewReader(head), input.Content)
	return input, expectedType, kind, nil
}

func mimeMatches(expected, detected, declared string) bool {
	if strings.HasPrefix(expected, "image/") || expected == "application/pdf" {
		return detected == expected && (declared == "" || declared == expected || declared == "application/octet-stream")
	}
	if expected == "text/plain" || expected == "text/csv" {
		return detected == "text/plain" && (declared == "" || strings.HasPrefix(declared, "text/") || declared == "application/octet-stream")
	}
	if expected == "application/zip" || strings.Contains(expected, "openxmlformats") {
		return (detected == "application/zip" || detected == "application/octet-stream") &&
			(declared == "" || declared == expected || declared == "application/zip" || declared == "application/octet-stream")
	}
	return false
}

func kindFromMIME(value string) Kind {
	if strings.HasPrefix(value, "image/") {
		return KindImage
	}
	return KindFile
}

func validateRename(fileName, mimeType string) (string, error) {
	fileName, expected, err := normalizeFileName(fileName)
	if err != nil {
		return "", err
	}
	if expected != mimeType {
		return "", ErrUnsupportedFile
	}
	return fileName, nil
}
