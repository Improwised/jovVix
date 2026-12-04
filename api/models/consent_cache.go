package models

import (
	"sync"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	"github.com/rs/xid"
)

// consentCacheTTL is how long a "this user has agreed" answer is reused before
// the database is asked again.
const consentCacheTTL = 60 * time.Second

// consentCacheSweepAt is the size at which expired entries are removed. The
// sweep runs at most once per consentCacheTTL, so a map full of live entries
// is not scanned on every write.
const consentCacheSweepAt = 10000

// consentCache remembers, for a short time, which users have agreed to which
// policy version, so the consent check does not query the database on every
// request (for example each /quiz/answer in a classroom).
//
// Only "agreed" is cached, never "not agreed", so a new agreement works at once.
// Every consent write calls forget for that user, so a withdrawal takes effect
// at once on this server; another API server reuses its answer for at most
// consentCacheTTL. A version change needs an API restart, which empties it.
//
// A check reads the database and then remembers the answer. A withdrawal saved
// in between must win, so forget raises gen, and remember only stores an answer
// read under the same gen (see generation).
type consentCache struct {
	mu        sync.Mutex
	entries   map[string]consentCacheEntry
	now       func() time.Time
	gen       uint64
	lastSweep time.Time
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

// generation returns a value to pass to remember. Read it before the database,
// so remember can tell whether a consent was saved during the read.
func (c *consentCache) generation() uint64 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.gen
}

// remember records that userID has agreed to version. gen is the value
// generation returned before the database was read; if any consent was saved
// since then, the answer may be out of date and is not stored.
func (c *consentCache) remember(userID, version string, gen uint64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if gen != c.gen {
		return
	}
	now := c.now()
	if len(c.entries) >= consentCacheSweepAt && now.Sub(c.lastSweep) >= consentCacheTTL {
		c.lastSweep = now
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
	c.gen++
	delete(c.entries, userID)
}

// consentRow builds one consent_records row. Every insert of a consent row
// uses it, so the columns are the same everywhere.
func consentRow(userID, version, action, channel string) goqu.Record {
	return goqu.Record{
		"id":             xid.New().String(),
		"user_id":        userID,
		"purpose":        constants.ConsentPurposeTermsAndPrivacy,
		"policy_version": version,
		"action":         action,
		"channel":        channel,
	}
}
