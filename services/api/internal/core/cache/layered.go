package cache

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strconv"
	"sync/atomic"
	"time"
)

type Remote interface {
	Get(context.Context, string) ([]byte, bool, error)
	Set(context.Context, string, []byte, time.Duration) error
	Delete(context.Context, string) error
	Increment(context.Context, string) (uint64, error)
	Publish(context.Context, string, string) error
	Subscribe(context.Context, string, func(string))
}

type Layered[V any] struct {
	namespace     string
	prefix        string
	channel       string
	generationKey string
	generation    atomic.Uint64
	local         *Memory[string, V]
	remote        Remote
	remoteTTL     time.Duration
	cancel        context.CancelFunc
}

func NewLayered[V any](namespace string, capacity int, localTTL, remoteTTL time.Duration, remote Remote) *Layered[V] {
	ctx, cancel := context.WithCancel(context.Background())
	cache := &Layered[V]{
		namespace:     namespace,
		prefix:        "alumnicommons:cache:" + namespace + ":",
		channel:       "alumnicommons:cache-invalidation:" + namespace,
		generationKey: "alumnicommons:cache-generation:" + namespace,
		local:         NewMemory[string, V](capacity, localTTL),
		remote:        remote,
		remoteTTL:     remoteTTL,
		cancel:        cancel,
	}
	if remote != nil {
		remote.Subscribe(ctx, cache.channel, cache.handleInvalidation)
	}
	return cache
}

func (c *Layered[V]) Get(ctx context.Context, key string) (V, bool, error) {
	generation, generationErr := c.currentGeneration(ctx)
	localKey := c.localKey(generation, key)
	if value, exists := c.local.Get(localKey); exists {
		if current, err := c.currentGeneration(ctx); err == nil && current != generation {
			var zero V
			return zero, false, nil
		}
		return value, true, generationErr
	}
	if c.remote == nil {
		var zero V
		return zero, false, nil
	}
	payload, exists, err := c.remote.Get(ctx, c.remoteKey(generation, key))
	if err != nil || !exists {
		var zero V
		return zero, false, err
	}
	var value V
	if err := json.Unmarshal(payload, &value); err != nil {
		_ = c.remote.Delete(ctx, c.remoteKey(generation, key))
		var zero V
		return zero, false, errors.New("cached value is invalid")
	}
	current, err := c.currentGeneration(ctx)
	if err != nil {
		return value, true, err
	}
	if current != generation {
		var zero V
		return zero, false, nil
	}
	c.local.Set(localKey, value)
	return value, true, nil
}

func (c *Layered[V]) Set(ctx context.Context, key string, value V) error {
	generation, generationErr := c.currentGeneration(ctx)
	c.local.Set(c.localKey(generation, key), value)
	if generationErr != nil {
		return generationErr
	}
	if c.remote == nil {
		return nil
	}
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return c.remote.Set(ctx, c.remoteKey(generation, key), payload, c.remoteTTL)
}

func (c *Layered[V]) Delete(ctx context.Context, key string) error {
	generation, generationErr := c.currentGeneration(ctx)
	c.local.Delete(c.localKey(generation, key))
	if generationErr != nil {
		return generationErr
	}
	if c.remote == nil {
		return nil
	}
	if err := c.remote.Delete(ctx, c.remoteKey(generation, key)); err != nil {
		return err
	}
	return c.remote.Publish(ctx, c.channel, "delete:"+key)
}

func (c *Layered[V]) Clear(ctx context.Context) error {
	c.local.Clear()
	if c.remote == nil {
		return nil
	}
	generation, err := c.remote.Increment(ctx, c.generationKey)
	if err != nil {
		return err
	}
	c.generation.Store(generation)
	return c.remote.Publish(ctx, c.channel, "clear:"+strconv.FormatUint(generation, 10))
}

func (c *Layered[V]) Close() { c.cancel() }

func (c *Layered[V]) remoteKey(generation uint64, key string) string {
	digest := sha256.Sum256([]byte(key))
	return c.prefix + strconv.FormatUint(generation, 10) + ":" + hex.EncodeToString(digest[:])
}

func (c *Layered[V]) localKey(generation uint64, key string) string {
	return strconv.FormatUint(generation, 10) + ":" + key
}

func (c *Layered[V]) currentGeneration(ctx context.Context) (uint64, error) {
	if c.remote == nil {
		return c.generation.Load(), nil
	}
	payload, exists, err := c.remote.Get(ctx, c.generationKey)
	if err != nil {
		return c.generation.Load(), err
	}
	if !exists {
		c.generation.Store(0)
		return 0, nil
	}
	generation, err := strconv.ParseUint(string(payload), 10, 64)
	if err != nil {
		return c.generation.Load(), errors.New("cache generation is invalid")
	}
	c.generation.Store(generation)
	return generation, nil
}

func (c *Layered[V]) handleInvalidation(message string) {
	const clearPrefix = "clear:"
	if len(message) > len(clearPrefix) && message[:len(clearPrefix)] == clearPrefix {
		if generation, err := strconv.ParseUint(message[len(clearPrefix):], 10, 64); err == nil {
			c.generation.Store(generation)
		}
		c.local.Clear()
		return
	}
	const prefix = "delete:"
	if len(message) > len(prefix) && message[:len(prefix)] == prefix {
		c.local.Delete(c.localKey(c.generation.Load(), message[len(prefix):]))
	}
}
