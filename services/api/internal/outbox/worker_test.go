package outbox

import (
	"context"
	"errors"
	"testing"
)

func TestRouterDispatchesRegisteredEvent(t *testing.T) {
	want := errors.New("handler result")
	router := Router{
		"profile.published": func(context.Context, Event) error { return want },
	}

	err := router.Dispatch(context.Background(), Event{Type: "profile.published"})
	if !errors.Is(err, want) {
		t.Fatalf("Dispatch() error = %v, want %v", err, want)
	}
}

func TestRouterRejectsUnknownEvent(t *testing.T) {
	err := (Router{}).Dispatch(context.Background(), Event{Type: "unknown.event"})
	if !errors.Is(err, ErrNoHandler) {
		t.Fatalf("Dispatch() error = %v, want ErrNoHandler", err)
	}
}
