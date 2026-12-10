package models

import (
	"github.com/doug-martin/goqu/v9"
	"github.com/rs/xid"
	"go.uber.org/zap"
)

const CookieConsentsTable = "cookie_consents"

// CookieConsent represents a row in the cookie_consents table.
// Categories is the JSON text {"functional":bool,"analytics":bool}.
type CookieConsent struct {
	ID            string  `json:"id" db:"id"`
	AnonID        string  `json:"anon_id" db:"anon_id"`
	UserID        *string `json:"user_id" db:"user_id"`
	Categories    string  `json:"categories" db:"categories"`
	PolicyVersion string  `json:"policy_version" db:"policy_version"`
	Action        string  `json:"action" db:"action"`
	CreatedAt     string  `json:"created_at" db:"created_at"`
}

// CookieConsentModel implements cookie consent database operations.
type CookieConsentModel struct {
	db     *goqu.Database
	logger *zap.Logger
}

// InitCookieConsentModel creates a new CookieConsentModel.
func InitCookieConsentModel(goquDB *goqu.Database, logger *zap.Logger) *CookieConsentModel {
	return &CookieConsentModel{db: goquDB, logger: logger}
}

// Insert adds a new cookie choice row without a user. Returns the generated id.
func (m *CookieConsentModel) Insert(anonID, categories, version, action string) (string, error) {
	id := xid.New().String()
	_, err := m.db.Insert(CookieConsentsTable).Rows(
		goqu.Record{
			"id":             id,
			"anon_id":        anonID,
			"categories":     categories,
			"policy_version": version,
			"action":         action,
		},
	).Executor().Exec()
	return id, err
}

// LatestByAnon returns the newest row for a browser.
// Returns nil, nil when no row exists.
func (m *CookieConsentModel) LatestByAnon(anonID string) (*CookieConsent, error) {
	var record CookieConsent
	found, err := m.db.From(CookieConsentsTable).
		Where(goqu.Ex{"anon_id": anonID}).
		Order(goqu.I("created_at").Desc(), goqu.I("id").Desc()).
		Limit(1).
		Executor().
		ScanStruct(&record)
	if err != nil {
		return nil, err
	}
	if !found {
		return nil, nil
	}
	return &record, nil
}

// LinkAnonToUser sets user_id on this browser's rows that have no user yet.
// Rows already linked to a user are left as they are. Returns the number of rows changed.
func (m *CookieConsentModel) LinkAnonToUser(anonID, userID string) (int64, error) {
	result, err := m.db.Update(CookieConsentsTable).
		Set(goqu.Record{"user_id": userID}).
		Where(goqu.Ex{"anon_id": anonID, "user_id": nil}).
		Executor().Exec()
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}
