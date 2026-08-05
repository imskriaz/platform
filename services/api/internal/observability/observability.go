package observability

import (
	"context"
	"errors"
	"os"

	"github.com/gofiber/fiber/v3"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/trace"
)

// Init configures the process tracer provider. The standard OpenTelemetry
// OTEL_EXPORTER_OTLP_* environment variables are used when an endpoint is set;
// otherwise tracing remains local and imposes no network dependency.
func Init(ctx context.Context, serviceName string) (func(context.Context) error, error) {
	res, err := resource.New(ctx,
		resource.WithFromEnv(),
		resource.WithTelemetrySDK(),
		resource.WithAttributes(attribute.String("service.name", serviceName)),
	)
	if err != nil {
		return nil, err
	}

	options := []sdktrace.TracerProviderOption{sdktrace.WithResource(res)}
	if os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT") != "" || os.Getenv("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT") != "" {
		exporter, err := otlptracehttp.New(ctx)
		if err != nil {
			return nil, err
		}
		options = append(options, sdktrace.WithBatcher(exporter))
	}

	provider := sdktrace.NewTracerProvider(options...)
	otel.SetTracerProvider(provider)
	return provider.Shutdown, nil
}

// FiberMiddleware records one server span per request while keeping the
// application independent from a Fiber-version-specific instrumentation shim.
func FiberMiddleware(instrumentationName string) fiber.Handler {
	tracer := otel.Tracer(instrumentationName)
	return func(c fiber.Ctx) error {
		method := c.Method()
		path := c.Path()
		if route := c.Route(); route != nil && route.Path != "" {
			path = route.Path
		}

		ctx, span := tracer.Start(c.Context(), method+" "+path,
			trace.WithSpanKind(trace.SpanKindServer),
			trace.WithAttributes(
				attribute.String("http.request.method", method),
				attribute.String("url.path", c.Path()),
				attribute.String("http.route", path),
			),
		)
		c.SetContext(ctx)
		defer span.End()

		err := c.Next()
		statusCode := c.Response().StatusCode()
		span.SetAttributes(attribute.Int("http.response.status_code", statusCode))
		if requestID := c.RequestID(); requestID != "" {
			span.SetAttributes(attribute.String("http.request.id", requestID))
		}
		if err != nil {
			span.RecordError(err)
			span.SetStatus(codes.Error, err.Error())
		} else if statusCode >= fiber.StatusInternalServerError {
			span.SetStatus(codes.Error, "server error")
		}
		return err
	}
}

// ShutdownAll composes telemetry shutdown functions for binaries that add
// metrics or logs later without changing process lifecycle handling.
func ShutdownAll(ctx context.Context, shutdowns ...func(context.Context) error) error {
	var joined error
	for i := len(shutdowns) - 1; i >= 0; i-- {
		if shutdowns[i] != nil {
			joined = errors.Join(joined, shutdowns[i](ctx))
		}
	}
	return joined
}
