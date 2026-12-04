package models

import (
	"database/sql"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	goqu "github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

func TestConsentCacheRemembersOnlyTheAgreedVersion(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	cache := newConsentCache(func() time.Time { return now })

	require.False(t, cache.agreed("u1", "2"))
	cache.remember("u1", "2")
	require.True(t, cache.agreed("u1", "2"))
	require.False(t, cache.agreed("u1", "3"), "a different version is not agreed")

	cache.forget("u1")
	require.False(t, cache.agreed("u1", "2"))
}

func TestConsentCacheExpires(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	cache := newConsentCache(func() time.Time { return now })
	cache.remember("u1", "2")

	now = now.Add(consentCacheTTL - time.Second)
	require.True(t, cache.agreed("u1", "2"))
	now = now.Add(time.Second)
	require.False(t, cache.agreed("u1", "2"))
}

func newConsentCacheTestModel(t *testing.T) (*ConsentRecordModel, *goqu.Database) {
	t.Helper()
	sqlDB, err := sql.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	t.Cleanup(func() { sqlDB.Close() })
	_, err = sqlDB.Exec(`CREATE TABLE consent_records (
		id             char(20) PRIMARY KEY,
		user_id        char(20) NOT NULL,
		purpose        text NOT NULL,
		policy_version text NOT NULL,
		action         text NOT NULL,
		channel        text NOT NULL,
		created_at     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`)
	require.NoError(t, err)
	db := goqu.New("sqlite3", sqlDB)
	model := InitConsentRecordModel(db, zap.NewNop())
	model.cache = newConsentCache(time.Now)
	return model, db
}

func TestHasCurrentConsentReusesAYesAndForgetsOnWrite(t *testing.T) {
	model, db := newConsentCacheTestModel(t)

	ok, err := model.HasCurrentConsent("u1", "2")
	require.NoError(t, err)
	require.False(t, ok, "no row means no consent")

	_, err = model.InsertRecord("u1", constants.ConsentPurposeTermsAndPrivacy, "2", "given", "gate")
	require.NoError(t, err)
	ok, err = model.HasCurrentConsent("u1", "2")
	require.NoError(t, err)
	require.True(t, ok)

	// Remove the rows behind the model's back: a cached "yes" does not ask the database.
	_, err = db.Delete(ConsentRecordsTable).Executor().Exec()
	require.NoError(t, err)
	ok, err = model.HasCurrentConsent("u1", "2")
	require.NoError(t, err)
	require.True(t, ok, "answered from the cache")

	// A withdrawal through the model clears the cache straight away.
	_, err = model.InsertRecord("u1", constants.ConsentPurposeTermsAndPrivacy, "2", "withdrawn", "settings")
	require.NoError(t, err)
	ok, err = model.HasCurrentConsent("u1", "2")
	require.NoError(t, err)
	require.False(t, ok)
}

func TestHasCurrentConsentNeedsTheCurrentVersion(t *testing.T) {
	model, _ := newConsentCacheTestModel(t)
	_, err := model.InsertRecord("u1", constants.ConsentPurposeTermsAndPrivacy, "1", "given", "signup")
	require.NoError(t, err)

	ok, err := model.HasCurrentConsent("u1", "2")
	require.NoError(t, err)
	require.False(t, ok)
}
