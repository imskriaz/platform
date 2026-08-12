package cache

import (
	"context"
	"strconv"
	"sync"
	"testing"
	"time"
)

type fakeRemote struct {
	mu       sync.Mutex
	values   map[string][]byte
	handlers []func(string)
}

func newFakeRemote() *fakeRemote {
	return &fakeRemote{values: map[string][]byte{}}
}

func (r *fakeRemote) Get(_ context.Context, key string) ([]byte, bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	value, exists := r.values[key]
	return append([]byte(nil), value...), exists, nil
}

func (r *fakeRemote) Set(_ context.Context, key string, value []byte, _ time.Duration) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.values[key] = append([]byte(nil), value...)
	return nil
}

func (r *fakeRemote) Delete(_ context.Context, key string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.values, key)
	return nil
}

func (r *fakeRemote) Increment(_ context.Context, key string) (uint64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	value, _ := strconv.ParseUint(string(r.values[key]), 10, 64)
	value++
	r.values[key] = []byte(strconv.FormatUint(value, 10))
	return value, nil
}

func (r *fakeRemote) Publish(_ context.Context, _ string, message string) error {
	r.mu.Lock()
	handlers := append([]func(string){}, r.handlers...)
	r.mu.Unlock()
	for _, handler := range handlers {
		handler(message)
	}
	return nil
}

func (r *fakeRemote) Subscribe(_ context.Context, _ string, handler func(string)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.handlers = append(r.handlers, handler)
}

func TestLayeredCacheSharesAndInvalidatesValues(t *testing.T) {
	remote := newFakeRemote()
	first := NewLayered[map[string]string]("test", 10, time.Minute, time.Minute, remote)
	second := NewLayered[map[string]string]("test", 10, time.Minute, time.Minute, remote)
	defer first.Close()
	defer second.Close()
	ctx := context.Background()
	if err := first.Set(ctx, "tenant", map[string]string{"name": "Site"}); err != nil {
		t.Fatal(err)
	}
	value, exists, err := second.Get(ctx, "tenant")
	if err != nil || !exists || value["name"] != "Site" {
		t.Fatalf("shared get = %#v, %t, %v", value, exists, err)
	}
	if err := first.Delete(ctx, "tenant"); err != nil {
		t.Fatal(err)
	}
	if _, exists, err := second.Get(ctx, "tenant"); err != nil || exists {
		t.Fatalf("deleted get exists=%t err=%v", exists, err)
	}
	if err := first.Set(ctx, "tenant", map[string]string{"name": "New"}); err != nil {
		t.Fatal(err)
	}
	if err := first.Clear(ctx); err != nil {
		t.Fatal(err)
	}
	if _, exists, err := second.Get(ctx, "tenant"); err != nil || exists {
		t.Fatalf("cleared get exists=%t err=%v", exists, err)
	}
}

func TestLayeredCacheCannotResurrectPreviousGeneration(t *testing.T) {
	remote := newFakeRemote()
	cache := NewLayered[map[string]string]("generation-test", 10, time.Minute, time.Minute, remote)
	defer cache.Close()
	ctx := context.Background()
	payload := []byte(`{"name":"stale"}`)
	oldRemoteKey := cache.remoteKey(0, "tenant")

	if err := cache.Clear(ctx); err != nil {
		t.Fatal(err)
	}
	if err := remote.Set(ctx, oldRemoteKey, payload, time.Minute); err != nil {
		t.Fatal(err)
	}
	if _, exists, err := cache.Get(ctx, "tenant"); err != nil || exists {
		t.Fatalf("previous generation became visible: exists=%t err=%v", exists, err)
	}
}
