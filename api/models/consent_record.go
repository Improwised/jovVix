package models

import (
	"time"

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

// WithdrawnAccount is a registered account whose user withdrew consent and has not agreed since.
type WithdrawnAccount struct {
	UserID      string `db:"user_id"`
	KratosID    string `db:"kratos_id"`
	Email       string `db:"email"`
	WithdrawnAt string `db:"withdrawn_at"`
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

// GiveConsent saves a "given" row for an existing user. It returns false when the user no longer exists.
// It locks the user row, which the account deletion also does: if the account is being deleted right
// now, this waits and then returns false, instead of saving a "yes" for an account that is gone.
func (m *ConsentRecordModel) GiveConsent(userID, version, channel string) (bool, error) {
	found := false
	err := m.db.WithTx(func(tx *goqu.TxDatabase) error {
		// Changes nothing, only takes the row lock. SQLite has no SELECT ... FOR SHARE.
		res, err := tx.Update(UserTable).Set(goqu.Record{"id": goqu.I("id")}).Where(goqu.Ex{"id": userID}).Executor().Exec()
		if err != nil {
			return err
		}
		count, err := res.RowsAffected()
		if err != nil || count == 0 {
			return err
		}
		found = true
		_, err = tx.Insert(ConsentRecordsTable).Rows(consentRow(userID, version, constants.ConsentActionGiven, channel)).Executor().Exec()
		return err
	})
	// Whatever was cached for this user is out of date now.
	m.cache.forget(userID)
	return found && err == nil, err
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

// AccountsWithdrawnBefore returns the registered accounts that withdrew consent at or before cutoff
// and have not agreed again, oldest first. Guests are not included: they have no Kratos account.
func (m *ConsentRecordModel) AccountsWithdrawnBefore(cutoff time.Time) ([]WithdrawnAccount, error) {
	accounts := []WithdrawnAccount{}
	err := m.withdrawnBefore(cutoff).ScanStructs(&accounts)
	return accounts, err
}

// IsWithdrawnBefore reports whether AccountsWithdrawnBefore would still return this user.
func (m *ConsentRecordModel) IsWithdrawnBefore(userID string, cutoff time.Time) (bool, error) {
	var account WithdrawnAccount
	return m.withdrawnBefore(cutoff).Where(goqu.Ex{"u.id": userID}).ScanStruct(&account)
}

// WithdrawnAt returns when the user withdrew consent, as AccountsWithdrawnBefore counts it. It
// returns false when the user has not withdrawn or has agreed again.
func (m *ConsentRecordModel) WithdrawnAt(userID string) (time.Time, bool, error) {
	var withdrawnAt time.Time
	found, err := m.db.From(goqu.T(ConsentRecordsTable).As("w")).
		Select("w.created_at").
		Where(goqu.Ex{"w.user_id": userID}, m.openWithdrawal()).
		Order(goqu.I("w.created_at").Asc()).
		Limit(1).
		ScanVal(&withdrawnAt)
	return withdrawnAt, found, err
}

// openWithdrawal matches the "withdrawn" rows (alias w) with no later "given" row, so agreeing again
// cancels a withdrawal. The wait counts from the first of them: withdrawing again after a policy
// version change adds a row, and that must not start the wait over.
func (m *ConsentRecordModel) openWithdrawal() goqu.Expression {
	givenLater := m.db.From(goqu.T(ConsentRecordsTable).As("g")).Select(goqu.L("1")).Where(
		goqu.Ex{"g.user_id": goqu.I("w.user_id"), "g.purpose": goqu.I("w.purpose"), "g.action": constants.ConsentActionGiven},
		// The same order as LatestRecord.
		goqu.L("(g.created_at, g.id) > (w.created_at, w.id)"),
	)
	return goqu.And(
		goqu.Ex{"w.purpose": constants.ConsentPurposeTermsAndPrivacy, "w.action": constants.ConsentActionWithdrawn},
		goqu.L("NOT EXISTS ?", givenLater),
	)
}

// withdrawnBefore is the query behind AccountsWithdrawnBefore and IsWithdrawnBefore.
func (m *ConsentRecordModel) withdrawnBefore(cutoff time.Time) *goqu.SelectDataset {
	withdrawnAt := goqu.MIN("w.created_at")

	return m.db.From(goqu.T(UserTable).As("u")).
		Join(goqu.T(ConsentRecordsTable).As("w"), goqu.On(goqu.Ex{"w.user_id": goqu.I("u.id")})).
		Select(
			goqu.I("u.id").As("user_id"),
			goqu.L("TRIM(u.kratos_id)").As("kratos_id"), // char(50), padded with spaces
			goqu.COALESCE(goqu.I("u.email"), "").As("email"),
			withdrawnAt.As("withdrawn_at"),
		).
		Where(
			goqu.I("u.kratos_id").IsNotNull(),
			m.openWithdrawal(),
		).
		GroupBy("u.id", "u.kratos_id", "u.email").
		Having(withdrawnAt.Lte(cutoff)).
		Order(withdrawnAt.Asc())
}
