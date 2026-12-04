package models

import (
	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	"go.uber.org/zap"
)

const ConsentRecordsTable = "consent_records"

// ConsentRecord represents a row in the consent_records table.
type ConsentRecord struct {
	ID            string `json:"id" db:"id"`
	UserID        string `json:"user_id" db:"user_id"`
	Purpose       string `json:"purpose" db:"purpose"`
	PolicyVersion string `json:"policy_version" db:"policy_version"`
	Action        string `json:"action" db:"action"`
	Channel       string `json:"channel" db:"channel"`
	CreatedAt     string `json:"created_at" db:"created_at"`
}

// ConsentRecordModel implements consent record database operations.
type ConsentRecordModel struct {
	db     *goqu.Database
	logger *zap.Logger
	cache  *consentCache
}

// InitConsentRecordModel creates a new ConsentRecordModel.
func InitConsentRecordModel(goquDB *goqu.Database, logger *zap.Logger) *ConsentRecordModel {
	return &ConsentRecordModel{db: goquDB, logger: logger, cache: sharedConsentCache}
}

// InsertRecord adds a new consent row. Returns the generated id.
func (m *ConsentRecordModel) InsertRecord(userID, purpose, version, action, channel string) (string, error) {
	row := consentRow(userID, version, action, channel)
	row["purpose"] = purpose
	_, err := m.db.Insert(ConsentRecordsTable).Rows(row).Executor().Exec()
	// Whatever was cached for this user is out of date now.
	m.cache.forget(userID)
	return row["id"].(string), err
}

// HasCurrentConsent reports whether the user's newest consent row is "given"
// for version. A recent "yes" is reused from a short cache (see consentCache),
// so the check does not query the database on every request.
func (m *ConsentRecordModel) HasCurrentConsent(userID, version string) (bool, error) {
	if m.cache.agreed(userID, version) {
		return true, nil
	}
	// Read before the database, so a withdrawal saved during the read is not
	// covered up by this (then old) answer.
	gen := m.cache.generation()
	record, err := m.LatestRecord(userID, constants.ConsentPurposeTermsAndPrivacy)
	if err != nil {
		return false, err
	}
	if record == nil || record.Action != constants.ConsentActionGiven || record.PolicyVersion != version {
		return false, nil
	}
	m.cache.remember(userID, version, gen)
	return true, nil
}

// LatestRecord returns the newest consent row for a user + purpose.
// Returns nil, nil when no row exists.
func (m *ConsentRecordModel) LatestRecord(userID, purpose string) (*ConsentRecord, error) {
	var record ConsentRecord
	found, err := m.db.From(ConsentRecordsTable).
		Where(goqu.Ex{"user_id": userID, "purpose": purpose}).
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

// CountUnconsentedAccounts returns the number of registered users (with a Kratos
// account) whose newest consent row (by created_at DESC, id DESC) is NOT 'given'
// for the given policy_version. Guests are not counted: they agree again the next
// time they join, and old guests may never come back.
func (m *ConsentRecordModel) CountUnconsentedAccounts(policyVersion string) (int, error) {
	// Subquery: for each user, find the id of their newest consent_records row.
	// Then check whether that row has action='given' and policy_version matches.
	subQ := m.db.From(ConsentRecordsTable).
		Select(goqu.L("cr2.id")).
		From(goqu.T("consent_records").As("cr2")).
		Where(goqu.Ex{"cr2.user_id": goqu.I("u.id"), "cr2.purpose": constants.ConsentPurposeTermsAndPrivacy}).
		Order(goqu.I("cr2.created_at").Desc(), goqu.I("cr2.id").Desc()).
		Limit(1)

	var count int
	_, err := m.db.From(goqu.T("users").As("u")).
		Select(goqu.L("COUNT(*)").As("count")).
		Where(
			goqu.I("u.kratos_id").IsNotNull(),
			goqu.L("NOT EXISTS (SELECT 1 FROM consent_records cr WHERE cr.user_id = u.id AND cr.id = (?) AND cr.action = ? AND cr.policy_version = ?)", subQ, constants.ConsentActionGiven, policyVersion),
		).
		ScanVal(&count)
	if err != nil {
		return 0, err
	}
	return count, nil
}
