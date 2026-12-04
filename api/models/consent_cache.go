package models

import (
	"sync"
	"time"

	"github.com/doug-martin/goqu/v9"
	"github.com/rs/xid"
)

// consentPurpose is the only purpose the consent flow records today.
const consentPurpose = "terms_and_privacy"

// consentCacheTTL is how long a "this user has agreed" answer is reused before
// the database is asked again.
const consentCacheTTL = 60 * time.Second

// consentCacheSweepAt is the size at which expired entries are removed.
const consentCacheSweepAt = 10000

// consentCache remembers, for a short time, which users have agreed to which
// policy version, so the consent check does not query the database on every
// request (for example each /quiz/answer in a classroom).
//
// Only "agreed" is cached, never "not agreed", so a new agreement works at once.
// Every consent write calls forget for that user, so a withdrawal takes effect
// at once on this server; another API server reuses its answer for at most
// consentCacheTTL. A version change needs an API restart, which empties it.
type consentCache struct {
	mu      sync.Mutex
	entries map[string]consentCacheEntry
	now     func() time.Time
}

type consentCacheEntry struct {
	version string
	expires time.Time
}

var sharedConsentCache = newConsentCache(time.Now)

func newConsentCache(now func() time.Time) *consentCache {
	return &consentCache{entries: map[string]consentCacheEntry{}, now: now}
}

// agreed reports whether userID is known to have agreed to version.
func (c *consentCache) agreed(userID, version string) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	entry, ok := c.entries[userID]
	if !ok {
		return false
	}
	if !c.now().Before(entry.expires) {
		delete(c.entries, userID)
		return false
	}
	return entry.version == version
}

// remember records that userID has agreed to version.
func (c *consentCache) remember(userID, version string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if len(c.entries) >= consentCacheSweepAt {
		for id, entry := range c.entries {
			if !now.Before(entry.expires) {
				delete(c.entries, id)
			}
		}
	}
	c.entries[userID] = consentCacheEntry{version: version, expires: now.Add(consentCacheTTL)}
}

// forget drops what is known about userID. Called after every consent write.
func (c *consentCache) forget(userID string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.entries, userID)
}

// consentRow builds one consent_records row. Every insert of a consent row
// uses it, so the columns are the same everywhere.
func consentRow(userID, version, action, channel string) goqu.Record {
	return goqu.Record{
		"id":             xid.New().String(),
		"user_id":        userID,
		"purpose":        consentPurpose,
		"policy_version": version,
		"action":         action,
		"channel":        channel,
	}
}
