package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/observability"
	"github.com/alumnicommons/platform/services/api/internal/outbox"
	"github.com/alumnicommons/platform/services/api/internal/search"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	shutdownTelemetry, err := observability.Init(ctx, "alumnicommons-outbox-worker")
	if err != nil {
		log.Fatalf("initialize OpenTelemetry: %v", err)
	}
	defer func() {
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := shutdownTelemetry(shutdownCtx); err != nil {
			log.Printf("OpenTelemetry shutdown: %v", err)
		}
	}()

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		log.Fatalf("open database: %v", err)
	}
	defer pool.Close()
	if err := pool.Ping(ctx); err != nil {
		log.Fatalf("connect database: %v", err)
	}

	hostname, _ := os.Hostname()
	workerID := fmt.Sprintf("%s-%d", hostname, os.Getpid())
	postProjection := search.NewPostProjection(pool)
	router := outbox.Router{
		outbox.EventPostUpserted: postProjection.Handle,
	}
	worker, err := outbox.NewWorker(
		pool,
		router,
		workerID,
		envInt32("OUTBOX_BATCH_SIZE", 20),
		envInt32("OUTBOX_MAX_RETRIES", 12),
	)
	if err != nil {
		log.Fatal(err)
	}
	pollInterval := time.Duration(envInt32("OUTBOX_POLL_MILLISECONDS", 1000)) * time.Millisecond
	log.Printf("starting durable outbox worker %s", workerID)
	if err := worker.Run(ctx, pollInterval); err != nil && !errors.Is(err, context.Canceled) {
		log.Fatalf("outbox worker stopped: %v", err)
	}
}

func envInt32(name string, fallback int32) int32 {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback
	}
	value, err := strconv.ParseInt(raw, 10, 32)
	if err != nil || value < 1 {
		log.Fatalf("%s must be a positive integer", name)
	}
	return int32(value)
}
