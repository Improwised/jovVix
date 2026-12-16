package middlewares

import (
	"strings"

	fiber "github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
)

// corsAllowHeaders and corsAllowMethods are the CORS settings every route has
// always used.
const (
	corsAllowHeaders = "Origin,Content-Type,Accept,Content-Length,Accept-Language,Accept-Encoding,Connection,Access-Control-Allow-Origin,Authorization,Options,X-AI-Base-Url,X-AI-Api-Key,X-AI-Model,X-AI-Vault-Password"
	corsAllowMethods = "GET,POST,HEAD,PUT,DELETE,PATCH,OPTIONS"
)

// sharedCookiePaths are the only routes the other websites in
// COOKIE_ALLOWED_ORIGINS may call: read the cookie settings and save a cookie
// choice. Not /cookie-consents/link, and no signed-in route: those stay
// limited to WEB_URL.
var sharedCookiePaths = map[string]bool{
	"/api/v1/cookie-consents/config": true,
	"/api/v1/cookie-consents":        true,
}

// CORS returns the API's CORS middleware. Every route allows WEB_URL, as
// before. The cookie routes in sharedCookiePaths also allow cookieOrigins
// (COOKIE_ALLOWED_ORIGINS), so a website such as example.com can share the
// cookie choice. With no cookieOrigins, it is exactly the old middleware.
func CORS(webURL string, cookieOrigins []string) fiber.Handler {
	newCORS := func(origins string) fiber.Handler {
		return cors.New(cors.Config{
			AllowHeaders:     corsAllowHeaders,
			AllowOrigins:     origins,
			AllowCredentials: true,
			AllowMethods:     corsAllowMethods,
		})
	}

	appOnly := newCORS(webURL)
	if len(cookieOrigins) == 0 {
		return appOnly
	}

	origins := cookieOrigins
	if webURL != "" {
		origins = append([]string{webURL}, cookieOrigins...)
	}
	shared := newCORS(strings.Join(origins, ","))

	return func(c *fiber.Ctx) error {
		// Routing ignores case and a trailing slash, so the check does too.
		path := strings.TrimSuffix(strings.ToLower(c.Path()), "/")
		if sharedCookiePaths[path] {
			return shared(c)
		}
		return appOnly(c)
	}
}
