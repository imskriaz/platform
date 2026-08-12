package assets

import (
	"bytes"
	"context"
	"os"
	"testing"
)

func TestFileStorePutOpenAndRemove(t *testing.T) {
	store, err := NewFileStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	stored, err := store.Put(context.Background(), "1", "2", bytes.NewBufferString("hello"))
	if err != nil {
		t.Fatal(err)
	}
	content, err := store.Open(context.Background(), stored.Key)
	if err != nil {
		t.Fatal(err)
	}
	if string(content.Data) != "hello" || stored.Size != 5 {
		t.Fatalf("stored = %#v, content = %q", stored, content.Data)
	}
	if err := store.Remove(context.Background(), stored.Key); err != nil {
		t.Fatal(err)
	}
	if err := store.Remove(context.Background(), stored.Key); err != nil {
		t.Fatalf("second remove failed: %v", err)
	}
	if _, err := store.Open(context.Background(), stored.Key); !os.IsNotExist(err) {
		t.Fatalf("open removed object error = %v", err)
	}
}

func TestFileStoreRejectsEscapingKey(t *testing.T) {
	store, err := NewFileStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.Open(context.Background(), "../outside"); err == nil {
		t.Fatal("escaping object key was accepted")
	}
}
