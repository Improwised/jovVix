package models

import (
	"database/sql"
	"fmt"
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
	cache.remember("u1", "2", cache.generation())
	require.True(t, cache.agreed("u1", "2"))
	require.False(t, cache.agreed("u1", "3"), "a different version is not agreed")

	cache.forget("u1")
	require.False(t, cache.agreed("u1", "2"))
}

func TestConsentCacheExpires(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	cache := newConsentCache(func() time.Time { return now })
	cache.remember("u1", "2", cache.generation())

	now = now.Add(consentCacheTTL - time.Second)
	require.True(t, cache.agreed("u1", "2"))
	now = now.Add(time.Second)
	require.False(t, cache.agreed("u1", "2"))
}

// A withdrawal saved while a check is reading the database must not be
// covered up by the "agreed" answer that check read.
func TestConsentCacheIgnoresAnAnswerReadBeforeAWrite(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	cache := newConsentCache(func() time.Time { return now })

	gen := cache.generation() // the check starts and reads "given"
	cache.forget("u1")        // meanwhile the user withdraws
	cache.remember("u1", "2", gen)
	require.False(t, cache.agreed("u1", "2"), "the old answer is not stored")

	// The next check starts after the write and is stored as usual.
	cache.remember("u1", "2", cache.generation())
	require.True(t, cache.agreed("u1", "2"))
}

// A map full of live entries is swept at most once per TTL, not on every write.
func TestConsentCacheSweepsAtMostOncePerTTL(t *testing.T) {
	now := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	cache := newConsentCache(func() time.Time { return now })
	for i := 0; i < consentCacheSweepAt; i++ {
		cache.entries[fmt.Sprintf("live%d", i)] = consentCacheEntry{version: "2", expires: now.Add(consentCacheTTL)}
	}

	cache.remember("a", "2", cache.generation())
	firstSweep := cache.lastSweep
	require.Equal(t, now, firstSweep, "full map: swept once")

	now = now.Add(time.Second)
	cache.remember("b", "2", cache.generation())
	require.Equal(t, firstSweep, cache.lastSweep, "no second sweep within the TTL")

	// After the TTL the live entries have expired, and the next write sweeps them.
	now = now.Add(consentCacheTTL)
	cache.remember("c", "2", cache.generation())
	require.Equal(t, now, cache.lastSweep)
	require.Len(t, cache.entries, 1, "only the new entry is left")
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
