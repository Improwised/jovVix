package models

import (
	"github.com/doug-martin/goqu/v9"
	"github.com/rs/xid"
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
}

// InitConsentRecordModel creates a new ConsentRecordModel.
func InitConsentRecordModel(goquDB *goqu.Database, logger *zap.Logger) *ConsentRecordModel {
	return &ConsentRecordModel{db: goquDB, logger: logger}
}

// InsertRecord adds a new consent row. Returns the generated id.
func (m *ConsentRecordModel) InsertRecord(userID, purpose, version, action, channel string) (string, error) {
	id := xid.New().String()
	_, err := m.db.Insert(ConsentRecordsTable).Rows(
		goqu.Record{
			"id":             id,
			"user_id":        userID,
			"purpose":        purpose,
			"policy_version": version,
			"action":         action,
			"channel":        channel,
		},
	).Executor().Exec()
	return id, err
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
		Where(goqu.Ex{"cr2.user_id": goqu.I("u.id"), "cr2.purpose": "terms_and_privacy"}).
		Order(goqu.I("cr2.created_at").Desc(), goqu.I("cr2.id").Desc()).
		Limit(1)

	var count int
	_, err := m.db.From(goqu.T("users").As("u")).
		Select(goqu.L("COUNT(*)").As("count")).
		Where(
			goqu.I("u.kratos_id").IsNotNull(),
			goqu.L("NOT EXISTS (SELECT 1 FROM consent_records cr WHERE cr.user_id = u.id AND cr.id = (?) AND cr.action = 'given' AND cr.policy_version = ?)", subQ, policyVersion),
		).
		ScanVal(&count)
	if err != nil {
		return 0, err
	}
	return count, nil
}
