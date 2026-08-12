package assets

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
)

type ObjectStore interface {
	Put(context.Context, string, string, io.Reader) (StoredObject, error)
	Open(context.Context, string) (ObjectContent, error)
	Exists(context.Context, string) (bool, error)
	Remove(context.Context, string) error
}

type FileStore struct{ root string }

func NewFileStore(root string) (*FileStore, error) {
	if strings.TrimSpace(root) == "" {
		return nil, errors.New("ASSET_STORAGE_ROOT is required")
	}
	absolute, err := filepath.Abs(root)
	if err != nil {
		return nil, fmt.Errorf("resolve asset storage root: %w", err)
	}
	if err := os.MkdirAll(absolute, 0o750); err != nil {
		return nil, fmt.Errorf("create asset storage root: %w", err)
	}
	return &FileStore{root: filepath.Clean(absolute)}, nil
}

func (store *FileStore) Put(ctx context.Context, networkID, siteID string, content io.Reader) (StoredObject, error) {
	if content == nil || networkID == "" || siteID == "" {
		return StoredObject{}, ErrInvalidInput
	}
	now := time.Now().UTC()
	key := filepath.ToSlash(filepath.Join(networkID, siteID, now.Format("2006"), now.Format("01"), uuid.NewString()))
	path, err := store.resolve(key)
	if err != nil {
		return StoredObject{}, err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o750); err != nil {
		return StoredObject{}, err
	}
	temporary, err := os.CreateTemp(filepath.Dir(path), ".upload-*")
	if err != nil {
		return StoredObject{}, err
	}
	temporaryName := temporary.Name()
	defer func() { _ = os.Remove(temporaryName) }()
	if err := temporary.Chmod(0o640); err != nil {
		_ = temporary.Close()
		return StoredObject{}, err
	}
	hash := sha256.New()
	limited := &io.LimitedReader{R: content, N: MaxUploadBytes + 1}
	written, err := io.Copy(io.MultiWriter(temporary, hash), limited)
	if err == nil && ctx.Err() != nil {
		err = ctx.Err()
	}
	if err == nil && written > MaxUploadBytes {
		err = ErrFileTooLarge
	}
	if err == nil {
		err = temporary.Sync()
	}
	closeErr := temporary.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return StoredObject{}, err
	}
	if err := os.Rename(temporaryName, path); err != nil {
		return StoredObject{}, err
	}
	if directory, err := os.Open(filepath.Dir(path)); err == nil {
		_ = directory.Sync()
		_ = directory.Close()
	}
	return StoredObject{Key: key, Size: written, Checksum: hex.EncodeToString(hash.Sum(nil))}, nil
}

func (store *FileStore) Open(_ context.Context, key string) (ObjectContent, error) {
	path, err := store.resolve(key)
	if err != nil {
		return ObjectContent{}, err
	}
	file, err := os.Open(path)
	if err != nil {
		return ObjectContent{}, err
	}
	defer file.Close()
	limited := &io.LimitedReader{R: file, N: MaxUploadBytes + 1}
	data, err := io.ReadAll(limited)
	if err != nil {
		return ObjectContent{}, err
	}
	if len(data) > MaxUploadBytes {
		return ObjectContent{}, ErrFileTooLarge
	}
	return ObjectContent{Data: data}, nil
}

func (store *FileStore) Exists(_ context.Context, key string) (bool, error) {
	path, err := store.resolve(key)
	if err != nil {
		return false, err
	}
	_, err = os.Stat(path)
	if err == nil {
		return true, nil
	}
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	return false, err
}

func (store *FileStore) Remove(_ context.Context, key string) error {
	path, err := store.resolve(key)
	if err != nil {
		return err
	}
	err = os.Remove(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (store *FileStore) resolve(key string) (string, error) {
	if key == "" || filepath.IsAbs(key) {
		return "", ErrInvalidInput
	}
	path := filepath.Clean(filepath.Join(store.root, filepath.FromSlash(key)))
	relative, err := filepath.Rel(store.root, path)
	if err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
		return "", ErrInvalidInput
	}
	return path, nil
}
