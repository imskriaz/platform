package cache

import (
	"container/list"
	"sync"
	"time"
)

type memoryEntry[K comparable, V any] struct {
	key       K
	value     V
	expiresAt time.Time
}

// Memory is a bounded, concurrency-safe LRU cache. It stores derived values
// only; callers remain responsible for an authoritative fallback.
type Memory[K comparable, V any] struct {
	mu       sync.Mutex
	capacity int
	ttl      time.Duration
	now      func() time.Time
	items    map[K]*list.Element
	order    *list.List
}

func NewMemory[K comparable, V any](capacity int, ttl time.Duration) *Memory[K, V] {
	if capacity < 1 {
		capacity = 1
	}
	return &Memory[K, V]{
		capacity: capacity,
		ttl:      ttl,
		now:      time.Now,
		items:    make(map[K]*list.Element, capacity),
		order:    list.New(),
	}
}

func (c *Memory[K, V]) Get(key K) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	element, exists := c.items[key]
	if !exists {
		var zero V
		return zero, false
	}
	entry := element.Value.(memoryEntry[K, V])
	if !entry.expiresAt.After(c.now()) {
		c.remove(element)
		var zero V
		return zero, false
	}
	c.order.MoveToFront(element)
	return entry.value, true
}

func (c *Memory[K, V]) Set(key K, value V) {
	c.mu.Lock()
	defer c.mu.Unlock()
	expiresAt := c.now().Add(c.ttl)
	if element, exists := c.items[key]; exists {
		element.Value = memoryEntry[K, V]{key: key, value: value, expiresAt: expiresAt}
		c.order.MoveToFront(element)
		return
	}
	element := c.order.PushFront(memoryEntry[K, V]{key: key, value: value, expiresAt: expiresAt})
	c.items[key] = element
	if c.order.Len() > c.capacity {
		c.remove(c.order.Back())
	}
}

func (c *Memory[K, V]) Delete(key K) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if element, exists := c.items[key]; exists {
		c.remove(element)
	}
}

func (c *Memory[K, V]) Clear() {
	c.mu.Lock()
	defer c.mu.Unlock()
	clear(c.items)
	c.order.Init()
}

func (c *Memory[K, V]) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.items)
}

func (c *Memory[K, V]) remove(element *list.Element) {
	if element == nil {
		return
	}
	entry := element.Value.(memoryEntry[K, V])
	delete(c.items, entry.key)
	c.order.Remove(element)
}
