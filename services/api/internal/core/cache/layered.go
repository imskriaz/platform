package cache

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"time"
)

type Remote interface {
	Get(context.Context, string) ([]byte, bool, error)
	Set(context.Context, string, []byte, time.Duration) error
	Delete(context.Context, string) error
	DeletePrefix(context.Context, string) error
	Publish(context.Context, string, string) error
	Subscribe(context.Context, string, func(string))
}

type Layered[V any] struct {
	namespace string
	prefix    string
	channel   string
	local     *Memory[string, V]
	remote    Remote
	remoteTTL time.Duration
	cancel    context.CancelFunc
}

func NewLayered[V any](namespace string, capacity int, localTTL, remoteTTL time.Duration, remote Remote) *Layered[V] {
	ctx, cancel := context.WithCancel(context.Background())
	cache := &Layered[V]{
		namespace: namespace,
		prefix:    "alumnicommons:cache:" + namespace + ":",
		channel:   "alumnicommons:cache-invalidation:" + namespace,
		local:     NewMemory[string, V](capacity, localTTL),
		remote:    remote,
		remoteTTL: remoteTTL,
		cancel:    cancel,
	}
	if remote != nil {
		remote.Subscribe(ctx, cache.channel, cache.handleInvalidation)
	}
	return cache
}

func (c *Layered[V]) Get(ctx context.Context, key string) (V, bool, error) {
	if value, exists := c.local.Get(key); exists {
		return value, true, nil
	}
	if c.remote == nil {
		var zero V
		return zero, false, nil
	}
	payload, exists, err := c.remote.Get(ctx, c.remoteKey(key))
	if err != nil || !exists {
		var zero V
		return zero, false, err
	}
	var value V
	if err := json.Unmarshal(payload, &value); err != nil {
		_ = c.remote.Delete(ctx, c.remoteKey(key))
		var zero V
		return zero, false, errors.New("cached value is invalid")
	}
	c.local.Set(key, value)
	return value, true, nil
}

func (c *Layered[V]) Set(ctx context.Context, key string, value V) error {
	c.local.Set(key, value)
	if c.remote == nil {
		return nil
	}
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return c.remote.Set(ctx, c.remoteKey(key), payload, c.remoteTTL)
}

func (c *Layered[V]) Delete(ctx context.Context, key string) error {
	c.local.Delete(key)
	if c.remote == nil {
		return nil
	}
	if err := c.remote.Delete(ctx, c.remoteKey(key)); err != nil {
		return err
	}
	return c.remote.Publish(ctx, c.channel, "delete:"+key)
}

func (c *Layered[V]) Clear(ctx context.Context) error {
	c.local.Clear()
	if c.remote == nil {
		return nil
	}
	if err := c.remote.DeletePrefix(ctx, c.prefix); err != nil {
		return err
	}
	return c.remote.Publish(ctx, c.channel, "clear")
}

func (c *Layered[V]) Close() { c.cancel() }

func (c *Layered[V]) remoteKey(key string) string {
	digest := sha256.Sum256([]byte(key))
	return c.prefix + hex.EncodeToString(digest[:])
}

func (c *Layered[V]) handleInvalidation(message string) {
	if message == "clear" {
		c.local.Clear()
		return
	}
	const prefix = "delete:"
	if len(message) > len(prefix) && message[:len(prefix)] == prefix {
		c.local.Delete(message[len(prefix):])
	}
}
