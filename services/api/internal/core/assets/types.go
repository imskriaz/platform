package assets

import (
	"io"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
)

type Kind string

const (
	KindAll   Kind = "all"
	KindImage Kind = "image"
	KindFile  Kind = "file"
)

type Status string

const (
	StatusActive  Status = "active"
	StatusDeleted Status = "deleted"
)

type Asset struct {
	ID               string    `json:"id"`
	NetworkID        string    `json:"-"`
	SiteID           string    `json:"-"`
	UploadedByUserID string    `json:"-"`
	ObjectKey        string    `json:"-"`
	FileName         string    `json:"file_name"`
	MIMEType         string    `json:"mime_type"`
	Kind             Kind      `json:"kind"`
	SizeBytes        int64     `json:"size_bytes"`
	ChecksumSHA256   string    `json:"-"`
	AltText          string    `json:"alt_text"`
	Status           Status    `json:"status"`
	ContentURL       string    `json:"content_url"`
	Revision         string    `json:"revision"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

type Page struct {
	Items []Asset         `json:"items"`
	Page  pagination.Page `json:"page"`
}

type ListInput struct {
	Kind   Kind
	Status Status
	Search string
	pagination.Input
}

type UploadInput struct {
	FileName     string
	DeclaredType string
	AltText      string
	SizeHint     int64
	Content      io.Reader
}

type MetadataInput struct {
	FileName string `json:"file_name"`
	AltText  string `json:"alt_text"`
	Revision string `json:"revision"`
}

type StateItem struct {
	ID       string `json:"id"`
	Revision string `json:"revision"`
}

type StateInput struct {
	Status Status      `json:"status"`
	Items  []StateItem `json:"items"`
}

type StateResult struct {
	Updated int `json:"updated"`
}

type DeleteInput struct {
	Revision string `json:"revision"`
}

type StoredObject struct {
	Key      string
	Size     int64
	Checksum string
}

type ObjectContent struct {
	Data []byte
}
