package cache

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"
)

func TestValkeyGetSetDeleteAndGenerationIncrement(t *testing.T) {
	valkeyURL := os.Getenv("TEST_VALKEY_URL")
	if valkeyURL == "" {
		t.Skip("TEST_VALKEY_URL is not configured")
	}
	client, err := NewValkey(valkeyURL)
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := client.Ping(ctx); err != nil {
		t.Fatalf("ping Valkey: %v", err)
	}

	prefix := fmt.Sprintf("alumnicommons:test:%d:", time.Now().UnixNano())
	firstKey := prefix + "first"
	secondKey := prefix + "second"
	generationKey := prefix + "generation"
	defer func() {
		_ = client.Delete(context.Background(), firstKey)
		_ = client.Delete(context.Background(), secondKey)
		_ = client.Delete(context.Background(), generationKey)
	}()

	if err := client.Set(ctx, firstKey, []byte("one"), time.Minute); err != nil {
		t.Fatalf("set value: %v", err)
	}
	value, found, err := client.Get(ctx, firstKey)
	if err != nil || !found || string(value) != "one" {
		t.Fatalf("get value = %q, %t, %v", value, found, err)
	}
	if err := client.Delete(ctx, firstKey); err != nil {
		t.Fatalf("delete value: %v", err)
	}
	if _, found, err := client.Get(ctx, firstKey); err != nil || found {
		t.Fatalf("deleted value found=%t err=%v", found, err)
	}

	firstGeneration, err := client.Increment(ctx, generationKey)
	if err != nil || firstGeneration != 1 {
		t.Fatalf("first generation = %d, %v", firstGeneration, err)
	}
	secondGeneration, err := client.Increment(ctx, generationKey)
	if err != nil || secondGeneration != 2 {
		t.Fatalf("second generation = %d, %v", secondGeneration, err)
	}
}
