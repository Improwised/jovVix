package v1

import (
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/utils"
	goqu "github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

// CookieConsentCookie is the strictly necessary cookie that holds the visitor's
// choice. The page reads it to decide what may load, so it is not HttpOnly and
// must not hold anything the API trusts.
const CookieConsentCookie = "jovvix_consent"

// CookieConsentIDCookie holds the browser's random ID (anon_id), which groups
// its rows in cookie_consents. It is HttpOnly: the page can neither read nor
// change it, so a visitor cannot put another browser's ID in it and link that
// browser's choices to their account.
const CookieConsentIDCookie = "jovvix_consent_id"

// cookieConfigOffMaxAge is how long a browser may reuse the "pop-up is off"
// reply, so a page load makes no extra request while the flow is off. After
// COOKIE_FLOW is turned on, visitors see the pop-up within this time.
const cookieConfigOffMaxAge = 5 * time.Minute

// cookieConsentLifetime is how long the choice is kept in the browser (12 months).
const cookieConsentLifetime = 365 * 24 * time.Hour

// CookieCategories are the optional categories a visitor can allow.
type CookieCategories struct {
	Functional bool `json:"functional"`
	Analytics  bool `json:"analytics"`
}

// cookieChoice is what the jovvix_consent cookie holds (URL-encoded JSON).
// It has no browser ID: that is in the HttpOnly jovvix_consent_id cookie.
type cookieChoice struct {
	Version    string           `json:"v"`
	Categories CookieCategories `json:"c"`
	Time       string           `json:"t"`
}

// CookieConsentController handles the cookie pop-up endpoints.
type CookieConsentController struct {
	model         *models.CookieConsentModel
	logger        *zap.Logger
	cookieConfig  config.CookieConsentConfig
	isDevelopment bool
}

// NewCookieConsentController returns a new CookieConsentController.
// It fails when the cookie settings are not valid, so the API does not start with bad settings.
func NewCookieConsentController(goqu *goqu.Database, logger *zap.Logger, cookieConfig config.CookieConsentConfig, isDevelopment bool) (*CookieConsentController, error) {
	if err := cookieConfig.Validate(isDevelopment); err != nil {
		return nil, err
	}
	return &CookieConsentController{
		model:         models.InitCookieConsentModel(goqu, logger),
		logger:        logger,
		cookieConfig:  cookieConfig,
		isDevelopment: isDevelopment,
	}, nil
}

// GetCookieConsentConfig returns the public cookie pop-up settings.
// swagger:route GET /v1/cookie-consents/config CookieConsents GetCookieConsentConfig
//
// Get cookie pop-up settings.
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseOkWithMessage
func (ctrl *CookieConsentController) GetCookieConsentConfig(c *fiber.Ctx) error {
	if !ctrl.cookieConfig.Enabled() {
		// The same for every visitor, so the browser may reuse it.
		c.Set(fiber.HeaderCacheControl, "public, max-age="+strconv.Itoa(int(cookieConfigOffMaxAge.Seconds())))
		return utils.JSONSuccess(c, http.StatusOK, map[string]any{
			"enabled": false,
		})
	}

	// The reply holds this visitor's choice: never store or reuse it.
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	data := map[string]any{
		"enabled":     true,
		"version":     ctrl.cookieConfig.PolicyVersion,
		"ga_id":       ctrl.cookieConfig.GAID,
		"privacy_url": ctrl.cookieConfig.PrivacyPolicyURL,
	}
	// Optional "full list" link (COOKIE_POLICY_URL). Sent only when set, so
	// the pop-ups show the link only then.
	if ctrl.cookieConfig.PolicyURL != "" {
		data["policy_url"] = ctrl.cookieConfig.PolicyURL
	}
	// The other websites that share this choice (COOKIE_ALLOWED_ORIGINS), so
	// the pop-up can name them. Sent only when there are some: otherwise the
	// choice covers this app alone and the pop-up must not say otherwise.
	if hosts := ctrl.cookieConfig.SharedHosts(); len(hosts) > 0 {
		data["shared_with"] = hosts
	}
	// Send back the visitor's current choice from the jovvix_consent cookie.
	// When the web app runs on another host than the API, the page cannot read
	// that cookie itself, so it uses this copy instead.
	if choice, ok := readCookieChoice(c.Cookies(CookieConsentCookie)); ok {
		data["choice"] = choice
	}
	return utils.JSONSuccess(c, http.StatusOK, data)
}

// SaveCookieConsent saves the visitor's cookie choice and sets the jovvix_consent cookie.
// Public: works before sign-in. Only registered when COOKIE_FLOW is enable.
// swagger:route POST /v1/cookie-consents CookieConsents SaveCookieConsent
//
// Save the visitor's cookie choice.
//
//	Consumes:
//	- application/json
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseOkWithMessage
//	  400: GenericResFailBadRequest
//	  500: GenericResError
func (ctrl *CookieConsentController) SaveCookieConsent(c *fiber.Ctx) error {
	// Only JSON is accepted. A browser sends JSON from another website only
	// after a CORS check, which the API allows for WEB_URL and the websites in
	// COOKIE_ALLOWED_ORIGINS alone (middlewares.CORS), so any other site cannot
	// save a choice for a visitor (a plain HTML form cannot send JSON).
	if !strings.HasPrefix(strings.ToLower(c.Get(fiber.HeaderContentType)), fiber.MIMEApplicationJSON) {
		return utils.JSONFail(c, http.StatusBadRequest, "the request body must be JSON")
	}

	var body struct {
		Functional *bool `json:"functional"`
		Analytics  *bool `json:"analytics"`
	}
	if err := json.Unmarshal(c.Body(), &body); err != nil || body.Functional == nil || body.Analytics == nil {
		return utils.JSONFail(c, http.StatusBadRequest, "functional and analytics must be true or false")
	}

	categories := CookieCategories{Functional: *body.Functional, Analytics: *body.Analytics}
	// Analytics cannot be allowed when no analytics tool is set up.
	if ctrl.cookieConfig.GAID == "" {
		categories.Analytics = false
	}

	// Keep this browser's anon_id when it has one. It is read only from the
	// HttpOnly cookie, never from jovvix_consent, which the page can change.
	anonID, ok := readAnonID(c.Cookies(CookieConsentIDCookie))
	if !ok {
		anonID = uuid.New().String()
	}

	version := ctrl.cookieConfig.PolicyVersion
	latest, err := ctrl.model.LatestByAnon(anonID)
	if err != nil {
		ctrl.logger.Error("error reading latest cookie consent", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrCookieConsent)
	}

	// The row stores every category, so the exact change can always be read
	// from the rows. "withdrawn" means nothing optional is allowed (for example
	// "Reject all", also on a first visit) or a category the visitor could
	// choose was turned off; otherwise "given". Analytics only counts when an
	// analytics tool is set up (it is forced off above when it is not).
	action := constants.ConsentActionGiven
	if !categories.Functional && !categories.Analytics {
		action = constants.ConsentActionWithdrawn
	}
	duplicate := false
	if latest != nil {
		var before CookieCategories
		if err := json.Unmarshal([]byte(latest.Categories), &before); err == nil {
			analyticsOff := ctrl.cookieConfig.GAID != "" && before.Analytics && !categories.Analytics
			if (before.Functional && !categories.Functional) || analyticsOff {
				action = constants.ConsentActionWithdrawn
			}
			// Same choice for the same version from the same browser: nothing
			// changed, so do not add another row. (Requests without the cookie
			// always add a row; flood protection belongs at the ingress.)
			duplicate = latest.PolicyVersion == version && before == categories
		}
	}

	if duplicate {
		action = latest.Action
	} else {
		categoriesJSON, err := json.Marshal(categories)
		if err != nil {
			return utils.JSONError(c, http.StatusInternalServerError, constants.ErrCookieConsent)
		}
		if _, err := ctrl.model.Insert(anonID, string(categoriesJSON), version, action); err != nil {
			ctrl.logger.Error("error inserting cookie consent", zap.Error(err))
			return utils.JSONError(c, http.StatusInternalServerError, constants.ErrCookieConsent)
		}
	}

	now := time.Now().UTC()
	choice := cookieChoice{Version: version, Categories: categories, Time: now.Format(time.RFC3339)}
	choiceJSON, err := json.Marshal(choice)
	if err != nil {
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrCookieConsent)
	}

	// Both cookies are set on every save, so they always expire together.
	// PathEscape writes a space as %20, which the page's decodeURIComponent
	// reads back correctly (QueryEscape's "+" would not be).
	// Not HttpOnly: the page must read the choice to decide what may load.
	ctrl.setCookie(c, CookieConsentCookie, url.PathEscape(string(choiceJSON)), false, now)
	ctrl.setCookie(c, CookieConsentIDCookie, anonID, true, now)
	// Remove copies left on another domain (after COOKIE_CONSENT_DOMAIN changed),
	// so an old choice can never be read instead of this one. Must come after
	// setCookie: c.Cookie replaces the first Set-Cookie with the same name.
	ctrl.expireOtherScopes(c, CookieConsentCookie)
	ctrl.expireOtherScopes(c, CookieConsentIDCookie)

	return utils.JSONSuccess(c, http.StatusOK, map[string]any{
		"version":    version,
		"categories": categories,
		"action":     action,
	})
}

// LinkCookieConsent links this browser's cookie choices to the signed-in user.
// Runs behind the existing ConsentExempt + Authenticated middlewares.
// swagger:route POST /v1/cookie-consents/link CookieConsents LinkCookieConsent
//
// Link the browser's cookie choices to the signed-in user.
//
//	Schemes: http, https
//
//	Responses:
//	  200: ResponseOkWithMessage
//	  401: GenericResFailConflict
//	  500: GenericResError
func (ctrl *CookieConsentController) LinkCookieConsent(c *fiber.Ctx) error {
	userID, ok := c.Locals(constants.ContextUid).(string)
	if !ok || userID == "" {
		return utils.JSONFail(c, http.StatusUnauthorized, constants.Unauthenticated)
	}

	// Only the HttpOnly ID is trusted: the page cannot change it, so a user can
	// link only the choices made in their own browser.
	anonID, ok := readAnonID(c.Cookies(CookieConsentIDCookie))
	if !ok {
		return utils.JSONSuccess(c, http.StatusOK, map[string]any{"linked": 0})
	}

	linked, err := ctrl.model.LinkAnonToUser(anonID, userID)
	if err != nil {
		ctrl.logger.Error("error linking cookie consent to user", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.ErrCookieConsent)
	}

	return utils.JSONSuccess(c, http.StatusOK, map[string]any{"linked": linked})
}

// linkBrowserCookieChoices links this browser's cookie choices to a user the
// API has just created (a guest), in the same request. The choice is usually
// made in the pop-up before the user exists, so its rows have no user_id yet.
// Only the HttpOnly jovvix_consent_id cookie is used, so a request can link
// only its own browser's rows. It does nothing when the cookie flow is off or
// the browser has no ID. An error is only logged: creating the user must not
// fail because of it, and POST /cookie-consents/link remains as a backup.
func linkBrowserCookieChoices(c *fiber.Ctx, model *models.CookieConsentModel, logger *zap.Logger, cookieConfig config.CookieConsentConfig, userID string) {
	if model == nil || !cookieConfig.Enabled() || userID == "" {
		return
	}
	anonID, ok := readAnonID(c.Cookies(CookieConsentIDCookie))
	if !ok {
		return
	}
	if _, err := model.LinkAnonToUser(anonID, userID); err != nil {
		logger.Error("error linking cookie consent to new user", zap.Error(err))
	}
}

// setCookie sets one of the two consent cookies with the same path, domain,
// lifetime and security settings.
func (ctrl *CookieConsentController) setCookie(c *fiber.Ctx, name, value string, httpOnly bool, now time.Time) {
	c.Cookie(&fiber.Cookie{
		Name:     name,
		Value:    value,
		Path:     "/",
		Domain:   ctrl.cookieDomain(c),
		Expires:  now.Add(cookieConsentLifetime),
		MaxAge:   int(cookieConsentLifetime.Seconds()),
		Secure:   !ctrl.isDevelopment,
		SameSite: fiber.CookieSameSiteLaxMode,
		HTTPOnly: httpOnly,
	})
}

// expireOtherScopes deletes the cookie called name on every domain it may
// still exist on from an earlier COOKIE_CONSENT_DOMAIN: this host only, and
// each parent domain of the host (for app.jovvix.com: app.jovvix.com and
// jovvix.com), except the domain the API is setting it on now.
//
// Why: with two cookies of the same name, the browser sends the older one
// first, and both this API (c.Cookies) and the page read the first one. A new
// "no" would then lose to an old "yes" until that old cookie expired.
//
// Raw Set-Cookie headers are used because Fiber's c.Cookie keeps only one
// cookie per name in a response.
func (ctrl *CookieConsentController) expireOtherScopes(c *fiber.Ctx, name string) {
	host := c.Hostname()
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	host = strings.ToLower(host)
	current := strings.ToLower(strings.TrimPrefix(ctrl.cookieDomain(c), "."))

	// "" means this host only (no Domain attribute).
	scopes := []string{""}
	if net.ParseIP(host) == nil {
		labels := strings.Split(host, ".")
		for i := 0; i+1 < len(labels); i++ {
			scopes = append(scopes, strings.Join(labels[i:], "."))
		}
	}

	for _, scope := range scopes {
		if scope == current {
			continue
		}
		header := name + "=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax"
		if scope != "" {
			header += "; Domain=" + scope
		}
		if !ctrl.isDevelopment {
			header += "; Secure"
		}
		c.Response().Header.Add(fiber.HeaderSetCookie, header)
	}
}

// cookieDomain returns COOKIE_CONSENT_DOMAIN when the request host belongs to it.
// Otherwise it returns "" (this host only): a browser silently drops a cookie whose
// domain does not match the host (e.g. ".jovvix.com" on 127.0.0.1), and the
// visitor would be asked again on every page load.
func (ctrl *CookieConsentController) cookieDomain(c *fiber.Ctx) string {
	domain := ctrl.cookieConfig.Domain
	if domain == "" {
		return ""
	}
	if hostMatchesDomain(c.Hostname(), domain) {
		return domain
	}
	ctrl.logger.Warn("COOKIE_CONSENT_DOMAIN does not match the request host; setting the cookie for this host only",
		zap.String("domain", domain), zap.String("host", c.Hostname()))
	return ""
}

// hostMatchesDomain reports whether host (with or without a port) is the domain or one of its sub-domains.
func hostMatchesDomain(host, domain string) bool {
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	host = strings.ToLower(host)
	domain = strings.ToLower(strings.TrimPrefix(domain, "."))
	return host == domain || strings.HasSuffix(host, "."+domain)
}

// readCookieChoice decodes the jovvix_consent cookie. ok is false when it is missing or broken.
func readCookieChoice(raw string) (cookieChoice, bool) {
	var choice cookieChoice
	if raw == "" {
		return choice, false
	}
	decoded, err := url.PathUnescape(raw)
	if err != nil {
		return choice, false
	}
	if err := json.Unmarshal([]byte(decoded), &choice); err != nil || choice.Version == "" {
		return cookieChoice{}, false
	}
	return choice, true
}

// readAnonID reads the jovvix_consent_id cookie. ok is false when it is
// missing or not a UUID.
func readAnonID(raw string) (string, bool) {
	parsed, err := uuid.Parse(raw)
	if err != nil {
		return "", false
	}
	return parsed.String(), true
}
