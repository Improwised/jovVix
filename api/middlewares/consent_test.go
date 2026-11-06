package middlewares

import (
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	myjwt "github.com/Improwised/jovvix/api/pkg/jwt"
	"github.com/Improwised/jovvix/api/utils"
	goqu "github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	fiber "github.com/gofiber/fiber/v2"
	_ "github.com/mattn/go-sqlite3"
	"github.com/rs/xid"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

// ---------- helpers ----------

func newConsentTestDB(t *testing.T) *goqu.Database {
	t.Helper()
	db, err := sql.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS users (
		id        char(20) PRIMARY KEY,
		kratos_id text NOT NULL DEFAULT '',
		first_name  text NOT NULL DEFAULT '',
		last_name   text NOT NULL DEFAULT '',
		email       text NOT NULL DEFAULT '',
		password    text,
		roles       text NOT NULL DEFAULT 'user',
		username    text NOT NULL UNIQUE,
		img_key     text NOT NULL DEFAULT ''
	)`)
	require.NoError(t, err)
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS consent_records (
		id             char(20) PRIMARY KEY,
		user_id        char(20) NOT NULL,
		purpose        text NOT NULL DEFAULT 'terms_and_privacy',
		policy_version text NOT NULL,
		action         text NOT NULL CHECK (action IN ('given','withdrawn')),
		channel        text NOT NULL CHECK (channel IN ('signup','gate','join','settings')),
		created_at     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`)
	require.NoError(t, err)
	_, err = db.Exec(`CREATE INDEX IF NOT EXISTS consent_records_user_idx
		ON consent_records (user_id, purpose, created_at DESC)`)
	require.NoError(t, err)
	return goqu.New("sqlite3", db)
}

func insertConsentRow(t *testing.T, db *goqu.Database, userID, purpose, version, action, channel string, createdAt ...string) {
	t.Helper()
	ts := time.Now().UTC().Format("2006-01-02 15:04:05")
	if len(createdAt) > 0 {
		ts = createdAt[0]
	}
	_, err := db.Insert(models.ConsentRecordsTable).Rows(
		goqu.Record{
			"id":             xid.New().String(),
			"user_id":        userID,
			"purpose":        purpose,
			"policy_version": version,
			"action":         action,
			"channel":        channel,
			"created_at":     ts,
		},
	).Executor().Exec()
	require.NoError(t, err)
}

func setUpGuestUser(t *testing.T, db *goqu.Database, username string) string {
	t.Helper()
	uid := xid.New().String()
	_, err := db.Insert(models.UserTable).Rows(
		goqu.Record{
			"id":       uid,
			"username": username,
			"roles":    "user",
		},
	).Executor().Exec()
	require.NoError(t, err)
	return uid
}

func newTestJWT(t *testing.T, cfg config.AppConfig, sub string) string {
	t.Helper()
	token, err := myjwt.CreateToken(cfg, sub, time.Now().Add(time.Hour))
	require.NoError(t, err)
	return token
}

type testApp struct {
	app           *fiber.App
	mw            *Middleware
	cfg           config.AppConfig
	db            *goqu.Database
	logger        *zap.Logger
	handlerCalled *bool
}

func newTestApp(t *testing.T, flowEnabled bool) *testApp {
	t.Helper()
	logger, _ := zap.NewDevelopment()
	db := newConsentTestDB(t)

	cfg := config.AppConfig{
		IsDevelopment: true,
		Secret:        "test-secret-for-jwt",
		JWTIssuer:     "test-issuer",
	}
	if flowEnabled {
		cfg.Consent = config.ConsentConfig{
			Flow:              "enable",
			PrivacyPolicyURL:  "https://example.com/privacy",
			TermsURL:          "https://example.com/terms",
			PolicyVersion:     "1",
			WithdrawGraceDays: 30,
		}
	}

	mwVal := NewMiddleware(cfg, logger, db)
	mw := &mwVal
	app := fiber.New()

	handlerCalled := false

	// Protected route — runs Authenticated then marks handlerCalled.
	app.Get("/protected", mw.Authenticated, func(c *fiber.Ctx) error {
		handlerCalled = true
		return c.SendStatus(http.StatusOK)
	})

	// Exempt route — uses ConsentExempt then Authenticated.
	app.Get("/exempt", mw.ConsentExempt, mw.Authenticated, func(c *fiber.Ctx) error {
		handlerCalled = true
		return c.SendStatus(http.StatusOK)
	})

	// Dual-middleware route — simulates /quiz/answer pattern.
	app.Get("/dual", mw.Authenticated, func(c *fiber.Ctx) error {
		return mw.CustomAuthenticated(c)
	}, func(c *fiber.Ctx) error {
		handlerCalled = true
		return c.SendStatus(http.StatusOK)
	})

	return &testApp{
		app:           app,
		mw:            mw,
		cfg:           cfg,
		db:            db,
		logger:        logger,
		handlerCalled: &handlerCalled,
	}
}

func (ta *testApp) setPolicyVersion(v string) {
	ta.mw.Config.Consent.PolicyVersion = v
}

func (ta *testApp) doRequest(t *testing.T, path string, token string) *http.Response {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.AddCookie(&http.Cookie{Name: constants.CookieUser, Value: token})
	}
	resp, err := ta.app.Test(req)
	require.NoError(t, err)
	return resp
}

func (ta *testApp) resetHandlerCalled() {
	*ta.handlerCalled = false
}

// ---------- tests ----------

func TestConsentCheck_FlowOff(t *testing.T) {
	ta := newTestApp(t, false)
	uid := setUpGuestUser(t, ta.db, "flowoff_user")
	token := newTestJWT(t, ta.cfg, uid)

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/protected", token)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.True(t, *ta.handlerCalled, "downstream handler should have been called")
}

func TestConsentCheck_FlowOn_NoConsentRow(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "noconsent_user")
	token := newTestJWT(t, ta.cfg, uid)

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/protected", token)
	require.Equal(t, http.StatusForbidden, resp.StatusCode)

	var body map[string]interface{}
	err := json.NewDecoder(resp.Body).Decode(&body)
	require.NoError(t, err)
	require.Equal(t, "error", body["status"])
	require.Equal(t, "consent_required", body["message"])
	require.Equal(t, float64(403), body["code"])
	require.False(t, *ta.handlerCalled, "downstream handler should NOT have been called on 403")
}

func TestConsentCheck_FlowOn_GivenCurrentVersion(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "given_current_user")
	token := newTestJWT(t, ta.cfg, uid)
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "1", "given", "gate")

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/protected", token)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.True(t, *ta.handlerCalled, "downstream handler should have been called")
}

func TestConsentCheck_FlowOn_GivenOldVersion(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "given_old_user")
	token := newTestJWT(t, ta.cfg, uid)
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "0", "given", "gate")

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/protected", token)
	require.Equal(t, http.StatusForbidden, resp.StatusCode)
	require.False(t, *ta.handlerCalled, "downstream handler should NOT have been called")
}

func TestConsentCheck_FlowOn_Withdrawn(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "withdrawn_user")
	token := newTestJWT(t, ta.cfg, uid)
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "1", "withdrawn", "settings")

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/protected", token)
	require.Equal(t, http.StatusForbidden, resp.StatusCode)
	require.False(t, *ta.handlerCalled, "downstream handler should NOT have been called")
}

func TestConsentCheck_FlowOn_ExemptRoute(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "exempt_user")
	token := newTestJWT(t, ta.cfg, uid)
	// No consent row at all.

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/exempt", token)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.True(t, *ta.handlerCalled, "downstream handler should have been called on exempt route")
}

func TestConsentCheck_FlowOn_VersionBumped(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "version_bump_user")
	token := newTestJWT(t, ta.cfg, uid)
	// Given consent for version 1, but the app now requires version 2.
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "1", "given", "gate")

	ta.setPolicyVersion("2")

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/protected", token)
	require.Equal(t, http.StatusForbidden, resp.StatusCode)
	require.False(t, *ta.handlerCalled, "downstream handler should NOT have been called after version bump")
}

func TestConsentCheck_FlowOn_DualMiddleware(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "dual_user")
	token := newTestJWT(t, ta.cfg, uid)
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "1", "given", "gate")

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/dual", token)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	require.True(t, *ta.handlerCalled, "downstream handler should have been called on dual-middleware route")
}

func TestConsentCheck_FlowOn_NoConsentRow_ReturnsSingleJSONObject(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "json_body_user")
	token := newTestJWT(t, ta.cfg, uid)

	resp := ta.doRequest(t, "/protected", token)

	// Verify it is a single JSON object (not an array, not empty)
	var body map[string]interface{}
	err := json.NewDecoder(resp.Body).Decode(&body)
	require.NoError(t, err, "response body must be valid JSON")
	require.Equal(t, "error", body["status"])
	require.Equal(t, "consent_required", body["message"])
	require.Equal(t, float64(403), body["code"])
	// Ensure there are only these 3 keys
	require.Len(t, body, 3, "response body should have exactly 3 keys: status, message, code")
}

func TestConsentCheck_NonConsentErrorFormatPreserved(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "nonconsent_fmt_user")
	token := newTestJWT(t, ta.cfg, uid)
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "1", "given", "gate")

	// A route that returns 400 using the existing JSONFail pattern.
	// This must still produce {"status":"fail","data":"..."}.
	ta.app.Get("/bad-request", ta.mw.Authenticated, func(c *fiber.Ctx) error {
		return utils.JSONFail(c, http.StatusBadRequest, "custom_bad_request")
	})

	resp := ta.doRequest(t, "/bad-request", token)
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)

	var body map[string]interface{}
	err := json.NewDecoder(resp.Body).Decode(&body)
	require.NoError(t, err)
	require.Equal(t, "fail", body["status"])
	require.Equal(t, "custom_bad_request", body["data"])
}

// TestConsentCheck_Real404_Unchanged verifies that unknown routes still get
// Fiber's default 404 response. The consent enforcement must not install a
// global error handler or otherwise alter non-consent responses.
func TestConsentCheck_Real404_Unchanged(t *testing.T) {
	ta := newTestApp(t, true)
	uid := setUpGuestUser(t, ta.db, "real404_user")
	token := newTestJWT(t, ta.cfg, uid)
	insertConsentRow(t, ta.db, uid, "terms_and_privacy", "1", "given", "gate")

	ta.resetHandlerCalled()
	resp := ta.doRequest(t, "/nonexistent-route", token)
	require.Equal(t, http.StatusNotFound, resp.StatusCode)

	body, err := io.ReadAll(resp.Body)
	require.NoError(t, err)
	require.Equal(t, "Cannot GET /nonexistent-route", string(body))
	require.False(t, *ta.handlerCalled, "downstream handler should NOT have been called")
}
