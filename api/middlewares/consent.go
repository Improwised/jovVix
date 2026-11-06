package middlewares

import (
	"net/http"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/utils"
	fiber "github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

// ConsentExempt marks the request as exempt from consent enforcement.
// Must be registered before the auth middleware.
func (m *Middleware) ConsentExempt(c *fiber.Ctx) error {
	c.Locals(constants.ContextConsentExempt, true)
	return c.Next()
}

// checkConsent verifies the user identified by userID has given consent for
// the current policy version. Returns (true, nil) when the request may
// proceed; (false, nil) when it must be refused with 403; or (false, err)
// on database error.
func (m *Middleware) checkConsent(c *fiber.Ctx, userID string) (bool, error) {
	// Flow off → no check.
	if !m.Config.Consent.Enabled() {
		return true, nil
	}

	// Exempt route flag set by ConsentExempt.
	if exempt, ok := c.Locals(constants.ContextConsentExempt).(bool); ok && exempt {
		return true, nil
	}

	// Already checked by an earlier middleware in the chain.
	if checked, ok := c.Locals(constants.ContextConsentChecked).(bool); ok && checked {
		return true, nil
	}

	record, err := m.consentModel.LatestRecord(userID, "terms_and_privacy")
	if err != nil {
		m.Logger.Error("consent check: database error", zap.Error(err))
		return false, err
	}
	if record == nil || record.Action != "given" || record.PolicyVersion != m.Config.Consent.PolicyVersion {
		return false, nil
	}

	return true, nil
}

// enforceConsent is a helper that wraps checkConsent. If the user is not
// allowed it writes the error response itself (using the same helpers as the
// rest of the middleware package) and returns false so the caller can return
// without calling c.Next(), which stops the chain and prevents the downstream
// handler from being called. On success it marks the request as checked and
// returns true so the caller can proceed to c.Next().
func (m *Middleware) enforceConsent(c *fiber.Ctx, userID string) bool {
	allowed, err := m.checkConsent(c, userID)
	if err != nil {
		utils.JSONError(c, http.StatusInternalServerError, constants.ErrGetUser)
		return false
	}
	if !allowed {
		utils.JSONError(c, http.StatusForbidden, constants.ErrConsentRequired)
		return false
	}
	c.Locals(constants.ContextConsentChecked, true)
	return true
}
