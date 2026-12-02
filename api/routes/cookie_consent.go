package routes

import (
	"github.com/Improwised/jovvix/api/config"
	controller "github.com/Improwised/jovvix/api/controllers/api/v1"
	"github.com/Improwised/jovvix/api/middlewares"
	goqu "github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

// setupCookieConsentController registers the cookie pop-up routes.
// The settings are loaded here (COOKIE_FLOW, COOKIE_POLICY_VERSION, COOKIE_CONSENT_DOMAIN,
// COOKIE_GA_ID), so the existing AppConfig is not changed.
func setupCookieConsentController(v1 fiber.Router, goqu *goqu.Database, logger *zap.Logger, middleware middlewares.Middleware, appConfig config.AppConfig) error {
	cookieConfig, err := config.LoadCookieConsentConfig()
	if err != nil {
		return err
	}

	cookieConsentController, err := controller.NewCookieConsentController(goqu, logger, cookieConfig, appConfig.IsDevelopment)
	if err != nil {
		return err
	}

	// Config route is ALWAYS registered (public). With the flow off it only says enabled=false.
	v1.Get("/cookie-consents/config", cookieConsentController.GetCookieConsentConfig)

	// Save and link routes exist only when the cookie flow is on.
	if cookieConfig.Enabled() {
		v1.Post("/cookie-consents", cookieConsentController.SaveCookieConsent)
		v1.Post("/cookie-consents/link", middleware.ConsentExempt, middleware.Authenticated, cookieConsentController.LinkCookieConsent)
	}

	return nil
}
