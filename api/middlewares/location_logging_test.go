package middlewares

import (
	"net/http/httptest"
	"strings"
	"testing"

	pMetrics "github.com/Improwised/jovvix/api/pkg/prometheus"
	"github.com/gofiber/fiber/v2"
	"github.com/prometheus/client_golang/prometheus"
	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
	"go.uber.org/zap/zaptest/observer"
)

func TestLocationRequestBodyIsRedacted(t *testing.T) {
	core, logs := observer.New(zapcore.DebugLevel)
	metrics := &pMetrics.PrometheusMetrics{RequestsMetrics: prometheus.NewCounterVec(prometheus.CounterOpts{Name: "test_location_requests_total", Help: "test"}, []string{"code"})}
	app := fiber.New()
	app.Use(LogHandler(zap.New(core), metrics))
	app.Post("/api/v1/user_played_quizes/:participant_id/location", func(c *fiber.Ctx) error { return c.JSON(fiber.Map{"saved": true}) })
	app.Post("/api/v1/other", func(c *fiber.Ctx) error { return c.JSON(fiber.Map{"saved": true}) })
	for _, path := range []string{"/api/v1/user_played_quizes/123/location", "/api/v1/other"} {
		req := httptest.NewRequest("POST", path, strings.NewReader(`{"latitude":22.3,"longitude":70.8}`))
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
	}
	entries := logs.All()
	if len(entries) != 2 {
		t.Fatalf("got %d log entries", len(entries))
	}
	if got := entries[0].ContextMap()["request"]; got != "<redacted>" {
		t.Fatalf("location body logged: %v", got)
	}
	if got := entries[1].ContextMap()["request"]; !strings.Contains(got.(string), "latitude") {
		t.Fatalf("unrelated body changed: %v", got)
	}
}
