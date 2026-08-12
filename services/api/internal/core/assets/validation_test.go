package assets

import (
	"bytes"
	"errors"
	"strings"
	"testing"
)

func TestInspectUploadAcceptsSupportedImage(t *testing.T) {
	png := []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52}
	input, mimeType, kind, err := inspectUpload(UploadInput{
		FileName: "photo.png", DeclaredType: "image/png", SizeHint: int64(len(png)), Content: bytes.NewReader(png), AltText: "Alumni group",
	})
	if err != nil {
		t.Fatal(err)
	}
	if mimeType != "image/png" || kind != KindImage || input.FileName != "photo.png" {
		t.Fatalf("upload = %#v, mime = %q, kind = %q", input, mimeType, kind)
	}
}

func TestInspectUploadRejectsExtensionMismatch(t *testing.T) {
	_, _, _, err := inspectUpload(UploadInput{
		FileName: "fake.png", DeclaredType: "image/png", SizeHint: 12, Content: strings.NewReader("plain text"),
	})
	if !errors.Is(err, ErrUnsupportedFile) {
		t.Fatalf("error = %v, want unsupported file", err)
	}
}

func TestNormalizeFileNameRejectsTraversalAndHiddenFiles(t *testing.T) {
	for _, fileName := range []string{"../secret.pdf", ".env", "photo.exe"} {
		if _, _, err := normalizeFileName(fileName); err == nil {
			t.Fatalf("file name %q was accepted", fileName)
		}
	}
}

func TestAltTextOnlyAppliesToImages(t *testing.T) {
	if _, err := normalizeAltText("Document description", KindFile); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("file alt text error = %v", err)
	}
}
