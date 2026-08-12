package cache

import (
	"context"
	"errors"
	"fmt"
	"time"

	valkey "github.com/valkey-io/valkey-go"
)

type Valkey struct {
	client valkey.Client
}

func NewValkey(rawURL string) (*Valkey, error) {
	if rawURL == "" {
		return nil, errors.New("VALKEY_URL is required")
	}
	options, err := valkey.ParseURL(rawURL)
	if err != nil {
		return nil, fmt.Errorf("parse VALKEY_URL: %w", err)
	}
	options.ClientName = "alumnicommons-api"
	options.Dialer.Timeout = 2 * time.Second
	options.ConnWriteTimeout = 2 * time.Second
	client, err := valkey.NewClient(options)
	if err != nil {
		return nil, fmt.Errorf("create Valkey client: %w", err)
	}
	return &Valkey{client: client}, nil
}

func (v *Valkey) Ping(ctx context.Context) error {
	return v.client.Do(ctx, v.client.B().Ping().Build()).Error()
}

func (v *Valkey) Get(ctx context.Context, key string) ([]byte, bool, error) {
	value, err := v.client.Do(ctx, v.client.B().Get().Key(key).Build()).AsBytes()
	if valkey.IsValkeyNil(err) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	return append([]byte(nil), value...), true, nil
}

func (v *Valkey) Set(ctx context.Context, key string, value []byte, ttl time.Duration) error {
	return v.client.Do(ctx, v.client.B().Set().Key(key).Value(string(value)).Ex(ttl).Build()).Error()
}

func (v *Valkey) Delete(ctx context.Context, key string) error {
	return v.client.Do(ctx, v.client.B().Del().Key(key).Build()).Error()
}

func (v *Valkey) Increment(ctx context.Context, key string) (uint64, error) {
	value, err := v.client.Do(ctx, v.client.B().Incr().Key(key).Build()).AsUint64()
	if err != nil {
		return 0, err
	}
	return value, nil
}

func (v *Valkey) Publish(ctx context.Context, channel, message string) error {
	return v.client.Do(ctx, v.client.B().Publish().Channel(channel).Message(message).Build()).Error()
}

func (v *Valkey) Subscribe(ctx context.Context, channel string, handler func(string)) {
	go func() {
		for ctx.Err() == nil {
			err := v.client.Receive(ctx, v.client.B().Subscribe().Channel(channel).Build(), func(message valkey.PubSubMessage) {
				handler(message.Message)
			})
			if ctx.Err() != nil {
				return
			}
			if err != nil {
				timer := time.NewTimer(time.Second)
				select {
				case <-ctx.Done():
					timer.Stop()
					return
				case <-timer.C:
				}
			}
		}
	}()
}

func (v *Valkey) Close() { v.client.Close() }
