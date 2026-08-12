package cache

import (
	"sync"
	"testing"
	"time"
)

func TestMemoryGetSetDeleteClearExpiryAndBound(t *testing.T) {
	clock := time.Unix(100, 0)
	values := NewMemory[string, string](2, time.Minute)
	values.now = func() time.Time { return clock }
	values.Set("a", "one")
	values.Set("b", "two")
	if value, ok := values.Get("a"); !ok || value != "one" {
		t.Fatalf("Get(a) = %q, %t", value, ok)
	}
	values.Set("c", "three")
	if _, ok := values.Get("b"); ok {
		t.Fatal("least recently used value was not evicted")
	}
	values.Delete("a")
	if _, ok := values.Get("a"); ok {
		t.Fatal("deleted value was returned")
	}
	clock = clock.Add(2 * time.Minute)
	if _, ok := values.Get("c"); ok {
		t.Fatal("expired value was returned")
	}
	values.Set("d", "four")
	values.Clear()
	if values.Len() != 0 {
		t.Fatalf("cache length = %d, want 0", values.Len())
	}
}

func TestMemorySupportsConcurrentGetAndSet(t *testing.T) {
	values := NewMemory[int, int](64, time.Minute)
	var group sync.WaitGroup
	for worker := 0; worker < 16; worker++ {
		group.Add(1)
		go func(offset int) {
			defer group.Done()
			for index := 0; index < 1000; index++ {
				key := (offset + index) % 64
				values.Set(key, index)
				_, _ = values.Get(key)
			}
		}(worker)
	}
	group.Wait()
	if values.Len() > 64 {
		t.Fatalf("cache length = %d, exceeds capacity", values.Len())
	}
}
