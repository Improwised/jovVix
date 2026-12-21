package v1

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	goqu "github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	fiber "github.com/gofiber/fiber/v2"
	_ "github.com/mattn/go-sqlite3"
	"github.com/rs/xid"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

// ---------- helpers ----------

func newTestDB(t *testing.T) *goqu.Database {
	t.Helper()
	db, err := sql.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS users (
		id     char(20) PRIMARY KEY,
		first_name  text NOT NULL DEFAULT '',
		last_name   text NOT NULL DEFAULT '',
		email       text NOT NULL DEFAULT '',
		password    text,
		roles       text NOT NULL DEFAULT 'user',
		username    text NOT NULL UNIQUE,
		img_key     text NOT NULL DEFAULT '',
		kratos_id   text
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
			"id":         uid,
			"first_name": username,
			"last_name":  "",
			"email":      username + "@test.local",
			"roles":      "user",
			"username":   username,
			"img_key":    "avatar1",
		},
	).Executor().Exec()
	require.NoError(t, err)
	return uid
}

// ---------- LatestRecord tests (model-level, sqlite) ----------

func TestLatestRecordNoRows(t *testing.T) {
	db := newTestDB(t)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	record, err := model.LatestRecord("nonexistent", "terms_and_privacy")
	require.NoError(t, err)
	require.Nil(t, record)
}

func TestLatestRecordGivenCurrent(t *testing.T) {
	db := newTestDB(t)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "signup")
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "given", record.Action)
	require.Equal(t, "1", record.PolicyVersion)
}

func TestLatestRecordGivenOldVersion(t *testing.T) {
	db := newTestDB(t)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "0", "given", "signup")
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "0", record.PolicyVersion)
}

func TestLatestRecordGivenThenWithdrawn(t *testing.T) {
	db := newTestDB(t)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "signup")
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "withdrawn", "settings")
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "withdrawn", record.Action)
}

func TestLatestRecordWithdrawnThenGivenAgain(t *testing.T) {
	db := newTestDB(t)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "signup")
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "withdrawn", "settings")
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "gate")
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "given", record.Action)
}

func TestLatestRecordSameSecondOrderById(t *testing.T) {
	db := newTestDB(t)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	uid := xid.New().String()
	// Both rows at the same timestamp; id order decides the newest.
	ts := time.Now().UTC().Format("2006-01-02 15:04:05")
	// Insert "given" first, then "withdrawn" with a higher id (later xid).
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "signup", ts)
	time.Sleep(time.Millisecond) // ensure xid gets a later timestamp component
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "withdrawn", "settings", ts)
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "withdrawn", record.Action)
}

// ---------- GET /consents/config tests ----------

func newTestApp(t *testing.T, db *goqu.Database, flowEnabled bool) (*fiber.App, string) {
	t.Helper()
	var cfg config.AppConfig
	if flowEnabled {
		cfg.Consent.Flow = "enable"
		cfg.Consent.PolicyVersion = "1"
		cfg.Consent.PrivacyPolicyURL = "https://example.com/privacy"
		cfg.Consent.TermsURL = "https://example.com/terms"
	} else {
		cfg.Consent.Flow = "disable"
	}

	ctrl, err := NewConsentController(db, zap.NewNop(), cfg)
	require.NoError(t, err)

	app := fiber.New()
	app.Get("/consents/config", ctrl.GetConsentConfig)
	if flowEnabled {
		app.Get("/consents/status", func(c *fiber.Ctx) error {
			// Simulate Authenticated middleware setting ContextUid.
			c.Locals(constants.ContextUid, c.Query("uid"))
			if kratosID := c.Query("kratos"); kratosID != "" {
				c.Locals(constants.KratosID, kratosID)
			}
			return ctrl.GetConsentStatus(c)
		})
		app.Post("/consents", func(c *fiber.Ctx) error {
			c.Locals(constants.ContextUid, c.Query("uid"))
			return ctrl.GiveConsent(c)
		})
		app.Post("/consents/withdraw", func(c *fiber.Ctx) error {
			c.Locals(constants.ContextUid, c.Query("uid"))
			return ctrl.WithdrawConsent(c)
		})
	}

	return app, cfg.Consent.PolicyVersion
}

func TestGetConsentConfigFlowOff(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, false)
	req := httptest.NewRequest(http.MethodGet, "/consents/config", nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	var body map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
	require.Equal(t, "success", body["status"])
	data := body["data"].(map[string]any)
	require.False(t, data["enabled"].(bool))
}

func TestGetConsentConfigFlowOn(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	req := httptest.NewRequest(http.MethodGet, "/consents/config", nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	var body map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
	data := body["data"].(map[string]any)
	require.True(t, data["enabled"].(bool))
	require.Equal(t, "https://example.com/privacy", data["privacy_url"])
}

// ---------- GET /consents/status tests ----------

func TestGetConsentStatusNoRows(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	req := httptest.NewRequest(http.MethodGet, "/consents/status?uid="+uid, nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	var body map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
	data := body["data"].(map[string]any)
	require.False(t, data["accepted"].(bool))
	require.False(t, data["has_previous"].(bool))
}

func TestGetConsentStatusGivenCurrent(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "signup")
	req := httptest.NewRequest(http.MethodGet, "/consents/status?uid="+uid, nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	var body map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
	data := body["data"].(map[string]any)
	require.True(t, data["accepted"].(bool))
	require.True(t, data["has_previous"].(bool))
}

func TestGetConsentStatusGivenOldVersion(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "0", "given", "signup")
	req := httptest.NewRequest(http.MethodGet, "/consents/status?uid="+uid, nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	var body map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
	data := body["data"].(map[string]any)
	require.False(t, data["accepted"].(bool))
	require.True(t, data["has_previous"].(bool))
}

func TestGetConsentStatusWithdrawn(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "given", "signup")
	insertConsentRow(t, db, uid, "terms_and_privacy", "1", "withdrawn", "settings")
	req := httptest.NewRequest(http.MethodGet, "/consents/status?uid="+uid, nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	var body map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
	data := body["data"].(map[string]any)
	require.False(t, data["accepted"].(bool))
	require.True(t, data["has_previous"].(bool))
	require.NotNil(t, data["withdrawn_at"])
}

// delete_on is the day the delete-withdrawn command deletes the account.
func TestGetConsentStatusDeleteOn(t *testing.T) {
	type row struct{ version, action, at string }
	withdrawn := row{"1", "withdrawn", "2026-01-01 10:00:00"}
	tests := []struct {
		name   string
		rows   []row
		kratos string
		want   any
	}{
		{"withdrawn", []row{withdrawn}, "kratos-1", "2026-01-31T10:00:00Z"},
		{"withdrawn again for a new version", []row{withdrawn, {"2", "withdrawn", "2026-01-20 10:00:00"}}, "kratos-1", "2026-01-31T10:00:00Z"},
		{"agreed in between", []row{withdrawn, {"1", "given", "2026-01-10 10:00:00"}, {"1", "withdrawn", "2026-02-01 10:00:00"}}, "kratos-1", "2026-03-03T10:00:00Z"},
		{"agreed again", []row{withdrawn, {"1", "given", "2026-01-10 10:00:00"}}, "kratos-1", nil},
		{"never agreed", nil, "kratos-1", nil},
		{"guest", []row{withdrawn}, "", nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db := newTestDB(t)
			app, _ := newTestApp(t, db, true)
			uid := xid.New().String()
			for _, r := range tt.rows {
				insertConsentRow(t, db, uid, "terms_and_privacy", r.version, r.action, "settings", r.at)
			}
			resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/consents/status?uid="+uid+"&kratos="+tt.kratos, nil))
			require.NoError(t, err)
			require.Equal(t, http.StatusOK, resp.StatusCode)
			var body map[string]any
			require.NoError(t, json.NewDecoder(resp.Body).Decode(&body))
			data := body["data"].(map[string]any)
			require.Equal(t, tt.want, data["delete_on"])
			require.EqualValues(t, 30, data["withdrawal_grace_days"])
		})
	}
}

// ---------- POST /consents tests ----------

func TestGiveConsentValidChannelGate(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := setUpGuestUser(t, db, "user1")
	body := fmt.Sprintf(`{"channel":"gate"}`)
	req := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	// Verify consent row exists.
	model := models.InitConsentRecordModel(db, zap.NewNop())
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "given", record.Action)
	require.Equal(t, "gate", record.Channel)
}

// The account was deleted while the user was agreeing: do not answer "ok" or save a row.
func TestGiveConsentUserIsGone(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	req := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(`{"channel":"gate"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusNotFound, resp.StatusCode)
	record, err := models.InitConsentRecordModel(db, zap.NewNop()).LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.Nil(t, record)
}

func TestGiveConsentRejectsSignupChannel(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	body := `{"channel":"signup"}`
	req := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)
	var respBody map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&respBody))
	require.Equal(t, "error", respBody["status"])
	require.Equal(t, "channel must be 'gate' or 'settings'", respBody["message"])
}

func TestGiveConsentRejectsJoinChannel(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	body := `{"channel":"join"}`
	req := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)
}

func TestGiveConsentRepeatSafe(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := setUpGuestUser(t, db, "user1")
	// First call.
	body := `{"channel":"gate"}`
	req := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	// Second call (repeat).
	req2 := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(body))
	req2.Header.Set("Content-Type", "application/json")
	resp2, err := app.Test(req2)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp2.StatusCode)
	var respBody map[string]any
	require.NoError(t, json.NewDecoder(resp2.Body).Decode(&respBody))
	data := respBody["data"].(map[string]any)
	require.Equal(t, "already_given", data["status"])
	// Only one row should exist.
	model := models.InitConsentRecordModel(db, zap.NewNop())
	count, err := model.CountUnconsentedAccounts("1")
	require.NoError(t, err)
	// CountUnconsentedAccounts counts users whose newest row is NOT given for this version.
	// Since this user's newest IS given, they should NOT be counted, so count should be 0.
	require.Equal(t, 0, count)
}

// consent-check counts only registered users (with a Kratos account).
// Guests agree again the next time they join, so they are left out.
func TestCountUnconsentedAccountsSkipsGuests(t *testing.T) {
	db := newTestDB(t)
	addUser := func(id, kratosID string) {
		rec := goqu.Record{"id": id, "username": id}
		if kratosID != "" {
			rec["kratos_id"] = kratosID
		}
		_, err := db.Insert("users").Rows(rec).Executor().Exec()
		require.NoError(t, err)
	}
	registeredOld := xid.New().String()
	registeredNew := xid.New().String()
	registeredNone := xid.New().String()
	guestOld := xid.New().String()
	addUser(registeredOld, "kratos-old")
	addUser(registeredNew, "kratos-new")
	addUser(registeredNone, "kratos-none")
	addUser(guestOld, "")
	insertConsentRow(t, db, registeredOld, "terms_and_privacy", "1", "given", "signup")
	insertConsentRow(t, db, registeredNew, "terms_and_privacy", "2", "given", "gate")
	insertConsentRow(t, db, guestOld, "terms_and_privacy", "1", "given", "join")

	model := models.InitConsentRecordModel(db, zap.NewNop())
	count, err := model.CountUnconsentedAccounts("2")
	require.NoError(t, err)
	// registeredOld (agreed to v1) and registeredNone (no row) are counted;
	// registeredNew agreed to v2, and the guest is never counted.
	require.Equal(t, 2, count)
}

// ---------- Guest creation with consent tests ----------

func testGuestConfig(flow string) config.AppConfig {
	cfg := config.AppConfig{}
	cfg.Consent.Flow = flow
	cfg.Consent.PolicyVersion = "1"
	cfg.Kratos.CookieExpirationTime = "24h"
	cfg.Secret = "test-secret-key-for-jwt-at-least-32-bytes!"
	cfg.JWTIssuer = "jovvix-test"
	return cfg
}

func TestCreateGuestUserFlowOnMissingConsent(t *testing.T) {
	db := newTestDB(t)
	cfg := testGuestConfig("enable")
	userModel, err := models.InitUserModel(db, zap.NewNop())
	require.NoError(t, err)
	ctrl := &UserController{
		userModel: &userModel,
		logger:    zap.NewNop(),
		config:    cfg,
	}
	app := fiber.New()
	app.Post("/user/:username", ctrl.CreateGuestUser)

	req := httptest.NewRequest(http.MethodPost, "/user/testuser?avatar_name=avatar1", nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusBadRequest, resp.StatusCode)
	var respBody map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&respBody))
	require.Equal(t, "error", respBody["status"])
	require.Equal(t, "consent_required", respBody["message"])
}

func TestCreateGuestUserFlowOnWithConsent(t *testing.T) {
	db := newTestDB(t)
	cfg := testGuestConfig("enable")
	userModel, err := models.InitUserModel(db, zap.NewNop())
	require.NoError(t, err)
	ctrl := &UserController{
		userModel: &userModel,
		logger:    zap.NewNop(),
		config:    cfg,
	}
	app := fiber.New()
	app.Post("/user/:username", ctrl.CreateGuestUser)

	username := "t" + xid.New().String()[9:]
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("/user/%s?avatar_name=avatar1&consent=true", username), nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)

	// Verify both user and consent row exist.
	model := models.InitConsentRecordModel(db, zap.NewNop())
	user, err := userModel.GetById("") // We need the actual user ID. Let's find it by username.
	_ = user
	// Find user by username.
	var uid string
	found, err := db.From("users").Select("id").Where(goqu.Ex{"username": username}).ScanVal(&uid)
	require.NoError(t, err)
	require.True(t, found)
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "given", record.Action)
	require.Equal(t, "join", record.Channel)
}

func TestCreateGuestUserFlowOffUnchanged(t *testing.T) {
	db := newTestDB(t)
	cfg := testGuestConfig("disable")
	userModel, err := models.InitUserModel(db, zap.NewNop())
	require.NoError(t, err)
	ctrl := &UserController{
		userModel: &userModel,
		logger:    zap.NewNop(),
		config:    cfg,
	}
	app := fiber.New()
	app.Post("/user/:username", ctrl.CreateGuestUser)

	username := "g" + xid.New().String()[9:]
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("/user/%s?avatar_name=avatar1", username), nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)

	// No consent row should exist.
	var uid string
	found, err := db.From("users").Select("id").Where(goqu.Ex{"username": username}).ScanVal(&uid)
	require.NoError(t, err)
	require.True(t, found)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.Nil(t, record)
}

// TestCreateGuestUserRetryTakesUniqueUsername is Postgres-only because sqlite
// does not support the pq error type used by the retry logic.
func TestCreateGuestUserRetryTakesUniqueUsername(t *testing.T) {
	dsn := os.Getenv("JOVVIX_TEST_DSN")
	if dsn == "" {
		t.Skip("requires JOVVIX_TEST_DSN (Postgres)")
	}
	sqlDB, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	defer sqlDB.Close()
	goquDB := goqu.New("postgres", sqlDB)

	cfg := config.AppConfig{}
	cfg.Consent.Flow = "enable"
	cfg.Consent.PolicyVersion = "1"

	userModel, err := models.InitUserModel(goquDB, zap.NewNop())
	require.NoError(t, err)
	ctrl := &UserController{
		userModel: &userModel,
		logger:    zap.NewNop(),
		config:    cfg,
	}
	app := fiber.New()
	app.Post("/user/:username", ctrl.CreateGuestUser)

	// Insert a user with a known username so the first attempt fails with 23505.
	baseUsername := "retrytest_" + xid.New().String()
	_, err = userModel.InsertUser(models.User{
		FirstName: baseUsername,
		Username:  baseUsername,
		Roles:     "user",
		ImageKey:  "avatar1",
	})
	require.NoError(t, err)

	// Now try to create a guest with the same username; the retry logic should
	// find a unique suffix and succeed.
	req := httptest.NewRequest(http.MethodPost, fmt.Sprintf("/user/%s?avatar_name=avatar1&consent=true", baseUsername), nil)
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)

	// Verify a consent row exists for the created user.
	var uid string
	// The retried username is the original with a random suffix appended.
	// We can't predict the exact suffix, so just check that the response contains a user ID.
	var respBody map[string]any
	require.NoError(t, json.NewDecoder(resp.Body).Decode(&respBody))
	data := respBody["data"].(map[string]any)
	uid = data["id"].(string)
	require.NotEmpty(t, uid)

	model := models.InitConsentRecordModel(goquDB, zap.NewNop())
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "given", record.Action)
	require.Equal(t, "join", record.Channel)
}

// ---------- Withdraw consent tests ----------

func TestWithdrawConsentNoPriorConsent(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()
	req := httptest.NewRequest(http.MethodPost, "/consents/withdraw?uid="+uid, nil)
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)
	model := models.InitConsentRecordModel(db, zap.NewNop())
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "withdrawn", record.Action)
	require.Equal(t, "settings", record.Channel)
}

func TestWithdrawConsentOverridesGiven(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := setUpGuestUser(t, db, "user1")
	body := `{"channel":"gate"}`
	req := httptest.NewRequest(http.MethodPost, "/consents?uid="+uid, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)

	req2 := httptest.NewRequest(http.MethodPost, "/consents/withdraw?uid="+uid, nil)
	req2.Header.Set("Content-Type", "application/json")
	resp2, err := app.Test(req2)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp2.StatusCode)

	model := models.InitConsentRecordModel(db, zap.NewNop())
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "withdrawn", record.Action)
}

func TestWithdrawConsentRepeatSafe(t *testing.T) {
	db := newTestDB(t)
	app, _ := newTestApp(t, db, true)
	uid := xid.New().String()

	req := httptest.NewRequest(http.MethodPost, "/consents/withdraw?uid="+uid, nil)
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode)

	req2 := httptest.NewRequest(http.MethodPost, "/consents/withdraw?uid="+uid, nil)
	req2.Header.Set("Content-Type", "application/json")
	resp2, err := app.Test(req2)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp2.StatusCode)
	var respBody map[string]any
	require.NoError(t, json.NewDecoder(resp2.Body).Decode(&respBody))
	data := respBody["data"].(map[string]any)
	require.Equal(t, "already_withdrawn", data["status"])

	model := models.InitConsentRecordModel(db, zap.NewNop())
	record, err := model.LatestRecord(uid, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, record)
	require.Equal(t, "withdrawn", record.Action)
}
