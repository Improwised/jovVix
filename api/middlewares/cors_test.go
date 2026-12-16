package middlewares

import (
	"net/http"
	"net/http/httptest"
	"testing"

	fiber "github.com/gofiber/fiber/v2"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	testWebURL  = "http://127.0.0.1:5000"
	testWebsite = "https://example.com"
)

// corsApp has the cookie routes, the link route and one signed-in route, all
// behind the CORS middleware.
func corsApp(cookieOrigins []string) *fiber.App {
	app := fiber.New()
	app.Use(CORS(testWebURL, cookieOrigins))
	ok := func(c *fiber.Ctx) error { return c.SendString("ok") }
	app.Get("/api/v1/cookie-consents/config", ok)
	app.Post("/api/v1/cookie-consents", ok)
	app.Post("/api/v1/cookie-consents/link", ok)
	app.Get("/api/v1/user/who", ok)
	return app
}

func corsRequest(t *testing.T, app *fiber.App, method, path, origin string) *http.Response {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set(fiber.HeaderOrigin, origin)
	if method == http.MethodOptions {
		req.Header.Set(fiber.HeaderAccessControlRequestMethod, http.MethodPost)
		req.Header.Set(fiber.HeaderAccessControlRequestHeaders, "content-type")
	}
	resp, err := app.Test(req)
	require.NoError(t, err)
	return resp
}

func allowedOrigin(resp *http.Response) string {
	return resp.Header.Get(fiber.HeaderAccessControlAllowOrigin)
}

func TestCORS_WebsiteMayUseOnlyTheCookieRoutes(t *testing.T) {
	app := corsApp([]string{testWebsite})

	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, "/api/v1/cookie-consents/config"},
		{http.MethodPost, "/api/v1/cookie-consents"},
		{http.MethodOptions, "/api/v1/cookie-consents"}, // preflight for the JSON POST
		{http.MethodGet, "/api/v1/cookie-consents/config/"},
		{http.MethodGet, "/API/V1/Cookie-Consents/Config"},
	} {
		resp := corsRequest(t, app, tc.method, tc.path, testWebsite)
		assert.Equal(t, testWebsite, allowedOrigin(resp), "%s %s", tc.method, tc.path)
		assert.Equal(t, "true", resp.Header.Get(fiber.HeaderAccessControlAllowCredentials), "%s %s", tc.method, tc.path)
		// Caches must keep one copy per origin.
		assert.Contains(t, resp.Header.Get(fiber.HeaderVary), fiber.HeaderOrigin, "%s %s", tc.method, tc.path)
	}
}

func TestCORS_WebsiteIsRefusedEverywhereElse(t *testing.T) {
	app := corsApp([]string{testWebsite})

	for _, tc := range []struct{ method, path string }{
		{http.MethodPost, "/api/v1/cookie-consents/link"},
		{http.MethodOptions, "/api/v1/cookie-consents/link"},
		{http.MethodGet, "/api/v1/user/who"},
		{http.MethodOptions, "/api/v1/user/who"},
	} {
		resp := corsRequest(t, app, tc.method, tc.path, testWebsite)
		assert.Empty(t, allowedOrigin(resp), "%s %s", tc.method, tc.path)
	}
}

func TestCORS_UnknownWebsiteIsRefused(t *testing.T) {
	app := corsApp([]string{testWebsite})
	for _, origin := range []string{"https://evil.example", "https://app.example.com.evil.example", "https://sub.example.com"} {
		resp := corsRequest(t, app, http.MethodGet, "/api/v1/cookie-consents/config", origin)
		assert.Empty(t, allowedOrigin(resp), origin)
	}
}

func TestCORS_AppStillAllowedEverywhere(t *testing.T) {
	app := corsApp([]string{testWebsite})
	for _, path := range []string{"/api/v1/cookie-consents/config", "/api/v1/user/who"} {
		resp := corsRequest(t, app, http.MethodGet, path, testWebURL)
		assert.Equal(t, testWebURL, allowedOrigin(resp), path)
	}
}

func TestCORS_NoExtraOriginsIsTheOldBehaviour(t *testing.T) {
	app := corsApp(nil)

	resp := corsRequest(t, app, http.MethodGet, "/api/v1/cookie-consents/config", testWebsite)
	assert.Empty(t, allowedOrigin(resp))

	resp = corsRequest(t, app, http.MethodGet, "/api/v1/user/who", testWebURL)
	assert.Equal(t, testWebURL, allowedOrigin(resp))
}
