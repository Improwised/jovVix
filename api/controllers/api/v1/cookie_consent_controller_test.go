package v1

import (
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	goqu "github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

// ---------- helpers ----------

func newCookieTestDB(t *testing.T) *goqu.Database {
	t.Helper()
	db, err := sql.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	_, err = db.Exec(`CREATE TABLE cookie_consents (
		id             char(20) PRIMARY KEY,
		anon_id        text NOT NULL,
		user_id        char(20),
		categories     text NOT NULL,
		policy_version text NOT NULL,
		action         text NOT NULL CHECK (action IN ('given','withdrawn')),
		created_at     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`)
	require.NoError(t, err)
	return goqu.New("sqlite3", db)
}

func cookieTestConfig(flow, gaID string) config.CookieConsentConfig {
	return config.CookieConsentConfig{
		Flow:             flow,
		PolicyVersion:    "2",
		Domain:           "",
		GAID:             gaID,
		PrivacyPolicyURL: "https://example.com/privacy",
	}
}

func newCookieTestApp(t *testing.T, db *goqu.Database, cfg config.CookieConsentConfig, isDev bool) *fiber.App {
	t.Helper()
	ctrl, err := NewCookieConsentController(db, zap.NewNop(), cfg, isDev)
	require.NoError(t, err)

	app := fiber.New()
	app.Get("/cookie-consents/config", ctrl.GetCookieConsentConfig)
	if cfg.Enabled() {
		app.Post("/cookie-consents", ctrl.SaveCookieConsent)
		app.Post("/cookie-consents/link", func(c *fiber.Ctx) error {
			// Simulate the Authenticated middleware setting ContextUid.
			if uid := c.Query("uid"); uid != "" {
				c.Locals(constants.ContextUid, uid)
			}
			return ctrl.LinkCookieConsent(c)
		})
	}
	return app
}

// postChoice saves a choice. cookies is the browser's Cookie header ("" for a
// new browser); browserCookies builds it from an earlier reply.
func postChoice(t *testing.T, app *fiber.App, body, cookies string) *http.Response {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/cookie-consents", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if cookies != "" {
		req.Header.Set("Cookie", cookies)
	}
	resp, err := app.Test(req)
	require.NoError(t, err)
	return resp
}

func choiceCookie(t *testing.T, resp *http.Response) (*http.Cookie, cookieChoice) {
	t.Helper()
	for _, ck := range resp.Cookies() {
		// Skip the deletions of copies on other domains (expireOtherScopes).
		if ck.Name == CookieConsentCookie && ck.MaxAge >= 0 {
			choice, ok := readCookieChoice(ck.Value)
			require.True(t, ok, "cookie value must decode")
			return ck, choice
		}
	}
	t.Fatalf("%s cookie not set", CookieConsentCookie)
	return nil, cookieChoice{}
}

// anonIDCookie returns the HttpOnly jovvix_consent_id cookie the reply set.
func anonIDCookie(t *testing.T, resp *http.Response) *http.Cookie {
	t.Helper()
	for _, ck := range resp.Cookies() {
		if ck.Name == CookieConsentIDCookie && ck.MaxAge >= 0 {
			return ck
		}
	}
	t.Fatalf("%s cookie not set", CookieConsentIDCookie)
	return nil
}

// browserCookies is the Cookie header a browser sends after this reply.
func browserCookies(t *testing.T, resp *http.Response) string {
	t.Helper()
	ck, _ := choiceCookie(t, resp)
	return CookieConsentCookie + "=" + ck.Value + "; " +
		CookieConsentIDCookie + "=" + anonIDCookie(t, resp).Value
}

// linkAs calls link as the given signed-in user with the given Cookie header.
func linkAs(t *testing.T, app *fiber.App, userID, cookies string) *http.Response {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/cookie-consents/link?uid="+userID, nil)
	if cookies != "" {
		req.Header.Set("Cookie", cookies)
	}
	resp, err := app.Test(req)
	require.NoError(t, err)
	return resp
}

func responseData(t *testing.T, resp *http.Response) map[string]any {
	t.Helper()
	raw, err := io.ReadAll(resp.Body)
	require.NoError(t, err)
	var parsed struct {
		Data map[string]any `json:"data"`
	}
	require.NoError(t, json.Unmarshal(raw, &parsed))
	return parsed.Data
}

func cookieRows(t *testing.T, db *goqu.Database) []models.CookieConsent {
	t.Helper()
	var rows []models.CookieConsent
	require.NoError(t, db.From(models.CookieConsentsTable).Order(goqu.I("id").Asc()).ScanStructs(&rows))
	return rows
}

// ---------- settings ----------

func TestNewCookieConsentControllerRejectsBadSettings(t *testing.T) {
	cfg := cookieTestConfig("enable", "not-a-ga-id")
	_, err := NewCookieConsentController(newCookieTestDB(t), zap.NewNop(), cfg, false)
	require.ErrorContains(t, err, "COOKIE_GA_ID")
}

// ---------- GET /cookie-consents/config ----------

func TestCookieConfigFlowOff(t *testing.T) {
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("disable", "G-ABC1234"), false)
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	data := responseData(t, resp)
	require.Equal(t, false, data["enabled"])
	require.Len(t, data, 1, "nothing else is shared when the flow is off")
	require.Equal(t, "public, max-age=300", resp.Header.Get("Cache-Control"),
		"the browser reuses the off answer instead of asking on every page load")
}

func TestCookieConfigFlowOn(t *testing.T) {
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("enable", "G-ABC1234"), false)
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.Equal(t, "private, no-store", resp.Header.Get("Cache-Control"),
		"the reply holds the visitor's choice, so it is never reused")
	data := responseData(t, resp)
	require.Equal(t, true, data["enabled"])
	require.Equal(t, "2", data["version"])
	require.Equal(t, "G-ABC1234", data["ga_id"])
	require.Equal(t, "https://example.com/privacy", data["privacy_url"])
}

func TestCookieConfigPolicyURLOnlyWhenSet(t *testing.T) {
	// Empty COOKIE_POLICY_URL: no policy_url, so the pop-ups show no
	// "full list" link.
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("enable", ""), false)
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.NotContains(t, responseData(t, resp), "policy_url")

	cfg := cookieTestConfig("enable", "")
	cfg.PolicyURL = "https://example.com/privacy#cookies-tracking"
	app = newCookieTestApp(t, newCookieTestDB(t), cfg, false)
	resp, err = app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.Equal(t, "https://example.com/privacy#cookies-tracking", responseData(t, resp)["policy_url"])

	// Flow off: still nothing but "enabled".
	cfg.Flow = "disable"
	app = newCookieTestApp(t, newCookieTestDB(t), cfg, false)
	resp, err = app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.Len(t, responseData(t, resp), 1)
}

func TestCookieConfigSharedWithOnlyWhenSet(t *testing.T) {
	// No COOKIE_ALLOWED_ORIGINS: the choice covers this app alone, so the
	// pop-up must not name another site.
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("enable", ""), false)
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.NotContains(t, responseData(t, resp), "shared_with")

	cfg := cookieTestConfig("enable", "")
	cfg.AllowedOrigins = "https://jovvix.com"
	app = newCookieTestApp(t, newCookieTestDB(t), cfg, false)
	resp, err = app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.Equal(t, []any{"jovvix.com"}, responseData(t, resp)["shared_with"])

	// Flow off: still nothing but "enabled".
	cfg.Flow = "disable"
	app = newCookieTestApp(t, newCookieTestDB(t), cfg, false)
	resp, err = app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.Len(t, responseData(t, resp), 1)
}

func TestCookieConfigReturnsChoiceFromCookie(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)

	// No cookie: no choice in the reply.
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil))
	require.NoError(t, err)
	require.NotContains(t, responseData(t, resp), "choice")

	// A saved choice comes back, so a page on another host can still use it.
	saved := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	req := httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil)
	req.Header.Set("Cookie", browserCookies(t, saved))
	resp, err = app.Test(req)
	require.NoError(t, err)
	choice, ok := responseData(t, resp)["choice"].(map[string]any)
	require.True(t, ok, "choice must be returned")
	require.NotContains(t, choice, "id", "the browser ID is never sent to the page")
	require.Equal(t, "2", choice["v"])
	require.Equal(t, map[string]any{"functional": true, "analytics": false}, choice["c"])

	// A broken cookie is ignored.
	req = httptest.NewRequest(http.MethodGet, "/cookie-consents/config", nil)
	req.Header.Set("Cookie", CookieConsentCookie+"=not-json")
	resp, err = app.Test(req)
	require.NoError(t, err)
	require.NotContains(t, responseData(t, resp), "choice")
}

func TestCookieRoutesAbsentWhenFlowOff(t *testing.T) {
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("disable", ""), false)
	resp := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	require.Equal(t, http.StatusNotFound, resp.StatusCode)
}

// ---------- POST /cookie-consents ----------

func TestSaveChoiceSetsCookieAndRow(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)

	resp := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	require.Equal(t, http.StatusOK, resp.StatusCode)

	ck, choice := choiceCookie(t, resp)
	require.Equal(t, "/", ck.Path)
	require.True(t, ck.Secure, "Secure outside development")
	require.False(t, ck.HttpOnly, "the page must be able to read the choice")
	require.Equal(t, http.SameSiteLaxMode, ck.SameSite)
	require.Equal(t, int(cookieConsentLifetime.Seconds()), ck.MaxAge)
	require.Equal(t, "2", choice.Version)
	require.Equal(t, CookieCategories{Functional: true, Analytics: false}, choice.Categories)
	decoded, err := url.PathUnescape(ck.Value)
	require.NoError(t, err)
	var raw map[string]any
	require.NoError(t, json.Unmarshal([]byte(decoded), &raw))
	require.NotContains(t, raw, "id", "the page-readable cookie holds no browser ID")

	idCookie := anonIDCookie(t, resp)
	require.True(t, idCookie.HttpOnly, "the page must not read or change the browser ID")
	require.True(t, idCookie.Secure, "Secure outside development")
	require.Equal(t, "/", idCookie.Path)
	require.Equal(t, http.SameSiteLaxMode, idCookie.SameSite)
	require.Equal(t, ck.MaxAge, idCookie.MaxAge, "both cookies expire together")
	_, err = uuid.Parse(idCookie.Value)
	require.NoError(t, err)

	rows := cookieRows(t, db)
	require.Len(t, rows, 1)
	require.Equal(t, idCookie.Value, rows[0].AnonID)
	require.Nil(t, rows[0].UserID, "no user before sign-in")
	require.Equal(t, "given", rows[0].Action)
	require.Equal(t, "2", rows[0].PolicyVersion)
	require.JSONEq(t, `{"functional":true,"analytics":false}`, rows[0].Categories)
}

func TestSaveChoiceNotSecureInDevelopment(t *testing.T) {
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("enable", ""), true)
	resp := postChoice(t, app, `{"functional":false,"analytics":false}`, "")
	ck, _ := choiceCookie(t, resp)
	require.False(t, ck.Secure)
	require.False(t, anonIDCookie(t, resp).Secure)
}

// expiredScopes lists, for the cookie called name, the Domain of every
// deletion in the reply ("" = this host only), without a leading dot.
func expiredScopes(resp *http.Response, name string) []string {
	var scopes []string
	for _, ck := range resp.Cookies() {
		if ck.Name == name && ck.MaxAge < 0 {
			scopes = append(scopes, strings.TrimPrefix(ck.Domain, "."))
		}
	}
	return scopes
}

func saveOnHost(t *testing.T, cfg config.CookieConsentConfig, host string) *http.Response {
	t.Helper()
	app := newCookieTestApp(t, newCookieTestDB(t), cfg, false)
	req := httptest.NewRequest(http.MethodPost, "/cookie-consents", strings.NewReader(`{"functional":false,"analytics":false}`))
	req.Header.Set("Content-Type", "application/json")
	req.Host = host
	resp, err := app.Test(req)
	require.NoError(t, err)
	return resp
}

func TestSaveChoiceDeletesCopiesOnOtherDomains(t *testing.T) {
	// Shared domain: delete the host-only and app.jovvix.com copies, keep
	// (and set) the .jovvix.com one.
	cfg := cookieTestConfig("enable", "")
	cfg.Domain = ".jovvix.com"
	resp := saveOnHost(t, cfg, "app.jovvix.com")
	for _, name := range []string{CookieConsentCookie, CookieConsentIDCookie} {
		require.ElementsMatch(t, []string{"", "app.jovvix.com"}, expiredScopes(resp, name), name)
	}
	ck, choice := choiceCookie(t, resp)
	require.Equal(t, "jovvix.com", strings.TrimPrefix(ck.Domain, "."))
	require.False(t, choice.Categories.Analytics)
	require.Equal(t, "jovvix.com", strings.TrimPrefix(anonIDCookie(t, resp).Domain, "."))

	// The deletions are Secure outside development, like the cookies they match.
	for _, ck := range resp.Cookies() {
		if ck.MaxAge < 0 {
			require.True(t, ck.Secure, "%s on %q", ck.Name, ck.Domain)
		}
	}
}

func TestSaveChoiceDeletesSharedCopiesWhenHostOnly(t *testing.T) {
	// The domain was shared before and is now this host only: delete the
	// copies on app.jovvix.com and jovvix.com, set the host-only one.
	resp := saveOnHost(t, cookieTestConfig("enable", ""), "app.jovvix.com")
	for _, name := range []string{CookieConsentCookie, CookieConsentIDCookie} {
		require.ElementsMatch(t, []string{"app.jovvix.com", "jovvix.com"}, expiredScopes(resp, name), name)
	}
	ck, _ := choiceCookie(t, resp)
	require.Empty(t, ck.Domain)
}

func TestSaveChoiceOnIPHostDeletesNothingElse(t *testing.T) {
	resp := saveOnHost(t, cookieTestConfig("enable", ""), "127.0.0.1:3000")
	require.Empty(t, expiredScopes(resp, CookieConsentCookie))
	require.Empty(t, expiredScopes(resp, CookieConsentIDCookie))
	choiceCookie(t, resp)
}

func TestSaveChoiceUsesConfiguredDomain(t *testing.T) {
	cfg := cookieTestConfig("enable", "")
	cfg.Domain = ".jovvix.com"
	app := newCookieTestApp(t, newCookieTestDB(t), cfg, false)
	req := httptest.NewRequest(http.MethodPost, "/cookie-consents", strings.NewReader(`{"functional":false,"analytics":false}`))
	req.Header.Set("Content-Type", "application/json")
	req.Host = "api.jovvix.com"
	resp, err := app.Test(req)
	require.NoError(t, err)
	ck, _ := choiceCookie(t, resp)
	require.Equal(t, "jovvix.com", strings.TrimPrefix(ck.Domain, "."))
	require.Equal(t, ck.Domain, anonIDCookie(t, resp).Domain)
}

func TestSaveChoiceDomainNotMatchingHostFallsBackToHostOnly(t *testing.T) {
	cfg := cookieTestConfig("enable", "")
	cfg.Domain = ".jovvix.com"
	app := newCookieTestApp(t, newCookieTestDB(t), cfg, true)
	req := httptest.NewRequest(http.MethodPost, "/cookie-consents", strings.NewReader(`{"functional":true,"analytics":false}`))
	req.Header.Set("Content-Type", "application/json")
	req.Host = "127.0.0.1:3000"
	resp, err := app.Test(req)
	require.NoError(t, err)
	ck, _ := choiceCookie(t, resp)
	require.Empty(t, ck.Domain, "a domain the browser would reject must not be sent")
}

func TestHostMatchesDomain(t *testing.T) {
	cases := []struct {
		host, domain string
		want         bool
	}{
		{"jovvix.com", ".jovvix.com", true},
		{"app.jovvix.com", ".jovvix.com", true},
		{"api.jovvix.com:443", "jovvix.com", true},
		{"APP.Jovvix.com", ".jovvix.com", true},
		{"127.0.0.1:3000", ".jovvix.com", false},
		{"localhost", ".jovvix.com", false},
		{"evil-jovvix.com", ".jovvix.com", false},
		{"jovvix.com.evil.io", ".jovvix.com", false},
	}
	for _, tc := range cases {
		require.Equal(t, tc.want, hostMatchesDomain(tc.host, tc.domain), "host %q domain %q", tc.host, tc.domain)
	}
}

func TestSaveChoiceBadBody(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	for _, body := range []string{``, `not json`, `{}`, `{"functional":true}`, `{"functional":"yes","analytics":false}`} {
		resp := postChoice(t, app, body, "")
		require.Equal(t, http.StatusBadRequest, resp.StatusCode, "body %q", body)
	}
	require.Empty(t, cookieRows(t, db), "no row for a bad request")
}

func TestSaveChoiceAnalyticsOffWithoutGA(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	resp := postChoice(t, app, `{"functional":true,"analytics":true}`, "")
	_, choice := choiceCookie(t, resp)
	require.False(t, choice.Categories.Analytics, "analytics cannot be allowed when GA is not set up")
	require.JSONEq(t, `{"functional":true,"analytics":false}`, cookieRows(t, db)[0].Categories)
}

func TestSaveChoiceReusesAnonIDAndDetectsWithdraw(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)

	first := postChoice(t, app, `{"functional":true,"analytics":true}`, "")

	second := postChoice(t, app, `{"functional":true,"analytics":false}`, browserCookies(t, first))
	require.Equal(t, anonIDCookie(t, first).Value, anonIDCookie(t, second).Value, "same browser keeps its anon_id")
	require.Equal(t, "withdrawn", responseData(t, second)["action"])

	rows := cookieRows(t, db)
	require.Len(t, rows, 2)
	require.Equal(t, "given", rows[0].Action)
	require.Equal(t, "withdrawn", rows[1].Action)
}

// A first "Reject all" must not look like consent in the audit log.
func TestSaveChoiceFirstRejectIsWithdrawn(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)
	resp := postChoice(t, app, `{"functional":false,"analytics":false}`, "")
	require.Equal(t, "withdrawn", responseData(t, resp)["action"])
	rows := cookieRows(t, db)
	require.Len(t, rows, 1)
	require.Equal(t, "withdrawn", rows[0].Action)
}

// A plain HTML form on another website cannot send JSON, so a non-JSON body
// is refused and nothing is saved.
func TestSaveChoiceRefusesNonJSON(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)
	req := httptest.NewRequest(http.MethodPost, "/cookie-consents",
		strings.NewReader(`{"functional":true,"analytics":true,"x":"="}`))
	req.Header.Set("Content-Type", "text/plain")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)
	require.Empty(t, cookieRows(t, db))
	for _, ck := range resp.Cookies() {
		require.NotEqual(t, CookieConsentCookie, ck.Name, "no cookie is set")
	}
}

func TestSaveChoiceAddingCategoryIsGiven(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)
	first := postChoice(t, app, `{"functional":false,"analytics":false}`, "")
	firstCookies := browserCookies(t, first)
	second := postChoice(t, app, `{"functional":true,"analytics":true}`, firstCookies)
	require.Equal(t, "given", responseData(t, second)["action"])
}

// Saving the same choice again (e.g. "Save" twice, or a class reopening
// Cookie settings) must not grow the table.
func TestSaveChoiceSameChoiceAddsNoRow(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)

	first := postChoice(t, app, `{"functional":true,"analytics":true}`, "")
	firstCookies := browserCookies(t, first)
	second := postChoice(t, app, `{"functional":true,"analytics":true}`, firstCookies)
	require.Equal(t, http.StatusOK, second.StatusCode)
	require.Equal(t, "given", responseData(t, second)["action"])
	_, secondChoice := choiceCookie(t, second)
	require.Equal(t, "2", secondChoice.Version, "cookie is still refreshed")

	require.Len(t, cookieRows(t, db), 1)

	// A real change still adds a row.
	third := postChoice(t, app, `{"functional":false,"analytics":true}`, firstCookies)
	require.Equal(t, "withdrawn", responseData(t, third)["action"])
	require.Len(t, cookieRows(t, db), 2)
}

// When GA is no longer set up, Analytics is forced off by the API; that is not
// the visitor withdrawing anything.
func TestSaveChoiceGARemovedIsNotWithdrawn(t *testing.T) {
	db := newCookieTestDB(t)
	withGA := newCookieTestApp(t, db, cookieTestConfig("enable", "G-ABC1234"), false)
	first := postChoice(t, withGA, `{"functional":false,"analytics":true}`, "")
	firstCookies := browserCookies(t, first)

	withoutGA := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	second := postChoice(t, withoutGA, `{"functional":true,"analytics":true}`, firstCookies)
	require.Equal(t, "given", responseData(t, second)["action"])
}

// The cookie value must decode the same way the page decodes it
// (decodeURIComponent, which leaves "+" as "+").
func TestSaveChoiceCookieValueHasNoPlus(t *testing.T) {
	db := newCookieTestDB(t)
	cfg := cookieTestConfig("enable", "")
	cfg.PolicyVersion = "Dec-2026.1"
	app := newCookieTestApp(t, db, cfg, false)

	resp := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	ck, choice := choiceCookie(t, resp)
	require.NotContains(t, ck.Value, "+")
	require.Equal(t, "Dec-2026.1", choice.Version)
}

func TestSaveChoiceBrokenIDGetsNewAnonID(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	resp := postChoice(t, app, `{"functional":false,"analytics":false}`, CookieConsentIDCookie+"=not-a-uuid")
	id := anonIDCookie(t, resp).Value
	_, err := uuid.Parse(id)
	require.NoError(t, err)
	require.Equal(t, id, cookieRows(t, db)[0].AnonID)
}

// The page can edit jovvix_consent. An ID written there (as older cookies
// had) must never choose the row's browser.
func TestSaveChoiceIgnoresIDInPageCookie(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	victim := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	victimID := anonIDCookie(t, victim).Value

	forged := url.PathEscape(`{"id":"` + victimID + `","v":"2","c":{"functional":true,"analytics":false}}`)
	resp := postChoice(t, app, `{"functional":false,"analytics":false}`, CookieConsentCookie+"="+forged)
	require.NotEqual(t, victimID, anonIDCookie(t, resp).Value)
	rows := cookieRows(t, db)
	require.Len(t, rows, 2)
	require.NotEqual(t, rows[0].AnonID, rows[1].AnonID)
}

// ---------- POST /cookie-consents/link ----------

func TestLinkNeedsSignedInUser(t *testing.T) {
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("enable", ""), false)
	resp, err := app.Test(httptest.NewRequest(http.MethodPost, "/cookie-consents/link", nil))
	require.NoError(t, err)
	require.Equal(t, http.StatusUnauthorized, resp.StatusCode)
}

func TestLinkSetsUserOnUnlinkedRows(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)

	first := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	cookies := browserCookies(t, first)
	anonID := anonIDCookie(t, first).Value
	postChoice(t, app, `{"functional":false,"analytics":false}`, cookies)

	// A different browser's row must not be touched.
	postChoice(t, app, `{"functional":true,"analytics":false}`, "")

	resp := linkAs(t, app, "user0000000000000001", cookies)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.EqualValues(t, 2, responseData(t, resp)["linked"])

	for _, row := range cookieRows(t, db) {
		if row.AnonID == anonID {
			require.NotNil(t, row.UserID)
			require.Equal(t, "user0000000000000001", strings.TrimSpace(*row.UserID))
		} else {
			require.Nil(t, row.UserID)
		}
	}

	// Linking again changes nothing; rows already linked keep their user.
	resp = linkAs(t, app, "user0000000000000002", cookies)
	require.EqualValues(t, 0, responseData(t, resp)["linked"])
}

// Ridham's review: a signed-in user puts another browser's ID in the cookie
// the page can edit and calls link. Nothing of the other browser is linked.
func TestLinkIgnoresIDInPageCookie(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	victim := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	victimID := anonIDCookie(t, victim).Value

	forged := url.PathEscape(`{"id":"` + victimID + `","v":"2","c":{"functional":true,"analytics":false}}`)
	resp := linkAs(t, app, "attacker000000000001", CookieConsentCookie+"="+forged)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.EqualValues(t, 0, responseData(t, resp)["linked"])
	for _, row := range cookieRows(t, db) {
		require.Nil(t, row.UserID, "the other browser's rows keep no user")
	}
}

// The choice cookie alone (no HttpOnly ID) links nothing.
func TestLinkNeedsIDCookie(t *testing.T) {
	db := newCookieTestDB(t)
	app := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)
	saved := postChoice(t, app, `{"functional":true,"analytics":false}`, "")
	ck, _ := choiceCookie(t, saved)
	resp := linkAs(t, app, "user0000000000000001", CookieConsentCookie+"="+ck.Value)
	require.EqualValues(t, 0, responseData(t, resp)["linked"])
}

func TestLinkWithoutChoiceCookie(t *testing.T) {
	app := newCookieTestApp(t, newCookieTestDB(t), cookieTestConfig("enable", ""), false)
	resp, err := app.Test(httptest.NewRequest(http.MethodPost, "/cookie-consents/link?uid=user0000000000000001", nil))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.EqualValues(t, 0, responseData(t, resp)["linked"])
}

// ---------- guest creation links the browser's choices ----------

// guestTestApps returns a cookie app and a guest-creation app on one database,
// with the cookie flow set by cookieFlow.
func guestTestApps(t *testing.T, cookieFlow string) (*goqu.Database, *fiber.App, *fiber.App) {
	t.Helper()
	db := newTestDB(t)
	_, err := db.Exec(`CREATE TABLE cookie_consents (
		id             char(20) PRIMARY KEY,
		anon_id        text NOT NULL,
		user_id        char(20),
		categories     text NOT NULL,
		policy_version text NOT NULL,
		action         text NOT NULL CHECK (action IN ('given','withdrawn')),
		created_at     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`)
	require.NoError(t, err)

	// The cookie routes always exist here, so a choice can be saved even
	// when the guest app runs with the flow off.
	cookieApp := newCookieTestApp(t, db, cookieTestConfig("enable", ""), false)

	cfg := testGuestConfig("disable")
	cfg.Cookie = cookieTestConfig(cookieFlow, "")
	ctrl, err := NewUserController(db, zap.NewNop(), cfg)
	require.NoError(t, err)
	guestApp := fiber.New()
	guestApp.Post("/user/:username", ctrl.CreateGuestUser)
	return db, cookieApp, guestApp
}

func createGuest(t *testing.T, app *fiber.App, db *goqu.Database, name, cookies string) string {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/user/"+name+"?avatar_name=Jade", nil)
	if cookies != "" {
		req.Header.Set("Cookie", cookies)
	}
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, "the guest is always created")
	var id string
	found, err := db.From("users").Select("id").Where(goqu.Ex{"username": name}).ScanVal(&id)
	require.NoError(t, err)
	require.True(t, found)
	return id
}

// The pop-up choice is made before the guest exists. Creating the guest gives
// that browser's rows the guest's user_id in the same request.
func TestCreateGuestLinksThisBrowsersCookieChoices(t *testing.T) {
	db, cookieApp, guestApp := guestTestApps(t, "enable")
	mine := postChoice(t, cookieApp, `{"functional":true,"analytics":false}`, "")
	myID := anonIDCookie(t, mine).Value
	postChoice(t, cookieApp, `{"functional":false,"analytics":false}`, browserCookies(t, mine))
	// Another browser's row.
	postChoice(t, cookieApp, `{"functional":true,"analytics":false}`, "")

	guestID := createGuest(t, guestApp, db, "guest1", browserCookies(t, mine))

	linked := 0
	for _, row := range cookieRows(t, db) {
		if row.AnonID == myID {
			require.NotNil(t, row.UserID)
			require.Equal(t, guestID, strings.TrimSpace(*row.UserID))
			linked++
		} else {
			require.Nil(t, row.UserID, "another browser's row keeps no user")
		}
	}
	require.Equal(t, 2, linked)
}

// Only the HttpOnly ID counts: an ID written in the page's cookie links nothing.
func TestCreateGuestIgnoresIDInPageCookie(t *testing.T) {
	db, cookieApp, guestApp := guestTestApps(t, "enable")
	victim := postChoice(t, cookieApp, `{"functional":true,"analytics":false}`, "")
	forged := url.PathEscape(`{"id":"` + anonIDCookie(t, victim).Value + `","v":"2","c":{"functional":true,"analytics":false}}`)

	createGuest(t, guestApp, db, "guest2", CookieConsentCookie+"="+forged)
	require.Nil(t, cookieRows(t, db)[0].UserID)
}

func TestCreateGuestWithoutCookieLinksNothing(t *testing.T) {
	db, cookieApp, guestApp := guestTestApps(t, "enable")
	postChoice(t, cookieApp, `{"functional":true,"analytics":false}`, "")
	createGuest(t, guestApp, db, "guest3", "")
	require.Nil(t, cookieRows(t, db)[0].UserID)
}

// Flow off = no change: creating a guest touches no cookie rows.
func TestCreateGuestFlowOffLinksNothing(t *testing.T) {
	db, cookieApp, guestApp := guestTestApps(t, "disable")
	saved := postChoice(t, cookieApp, `{"functional":true,"analytics":false}`, "")
	createGuest(t, guestApp, db, "guest4", browserCookies(t, saved))
	require.Nil(t, cookieRows(t, db)[0].UserID)
}
