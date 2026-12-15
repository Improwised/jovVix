package models_test

import (
	"database/sql"
	"fmt"
	"path/filepath"
	"testing"

	"github.com/Improwised/jovvix/api/models"
	goqu "github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	sqlite3 "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

// newNameUpdateTestDB opens a file-backed sqlite DB with a "kratos" schema
// attached on every connection, so UpdateKratosUserDetails (which reads
// outside its transaction and writes kratos.identities inside it) runs
// unchanged against sqlite.
func newNameUpdateTestDB(t *testing.T) *goqu.Database {
	t.Helper()
	dir := t.TempDir()
	kratosPath := filepath.Join(dir, "kratos.db")
	driverName := "sqlite3_name_update_" + filepath.Base(dir)
	sql.Register(driverName, &sqlite3.SQLiteDriver{
		ConnectHook: func(conn *sqlite3.SQLiteConn) error {
			_, err := conn.Exec(fmt.Sprintf("ATTACH DATABASE '%s' AS kratos", kratosPath), nil)
			return err
		},
	})

	db, err := sql.Open(driverName, filepath.Join(dir, "main.db"))
	require.NoError(t, err)
	t.Cleanup(func() { db.Close() })

	for _, stmt := range []string{
		`CREATE TABLE users (
			id          char(20) PRIMARY KEY,
			kratos_id   text,
			first_name  text NOT NULL DEFAULT '',
			last_name   text NOT NULL DEFAULT '',
			email       text NOT NULL DEFAULT '',
			username    text NOT NULL UNIQUE,
			roles       text NOT NULL DEFAULT 'user',
			img_key     text NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE consent_records (
			id             char(20) PRIMARY KEY,
			user_id        char(20) NOT NULL,
			purpose        text NOT NULL DEFAULT 'terms_and_privacy',
			policy_version text NOT NULL,
			action         text NOT NULL CHECK (action IN ('given','withdrawn')),
			channel        text NOT NULL CHECK (channel IN ('signup','gate','join','settings')),
			created_at     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
		)`,
		`CREATE TABLE kratos.identities (
			id     text PRIMARY KEY,
			traits blob NOT NULL
		)`,
	} {
		_, err = db.Exec(stmt)
		require.NoError(t, err)
	}
	return goqu.New("sqlite3", db)
}

type consentRow struct {
	ID            string `db:"id"`
	UserID        string `db:"user_id"`
	Purpose       string `db:"purpose"`
	PolicyVersion string `db:"policy_version"`
	Action        string `db:"action"`
	Channel       string `db:"channel"`
	CreatedAt     string `db:"created_at"`
}

func readConsentRows(t *testing.T, db *goqu.Database) []consentRow {
	t.Helper()
	var rows []consentRow
	err := db.From(models.ConsentRecordsTable).Order(goqu.C("id").Asc()).ScanStructs(&rows)
	require.NoError(t, err)
	return rows
}

// A name change must not touch consent_records: consent is keyed by users.id,
// which the name update never changes.
func TestNameUpdateLeavesConsentRecordsUnchanged(t *testing.T) {
	db := newNameUpdateTestDB(t)
	const userID = "cuser000000000000001"
	const kratosID = "11111111-2222-3333-4444-555555555555"

	_, err := db.Insert(models.UserTable).Rows(goqu.Record{
		"id": userID, "kratos_id": kratosID, "first_name": "Old", "last_name": "Name",
		"email": "old@example.com", "username": "oldname",
	}).Executor().Exec()
	require.NoError(t, err)
	_, err = db.Insert(models.KratosIdentityTable).Rows(goqu.Record{
		"id": kratosID, "traits": []byte(`{"name":{"first":"Old","last":"Name"},"email":"old@example.com","consent_version":"1"}`),
	}).Executor().Exec()
	require.NoError(t, err)
	for i, r := range []goqu.Record{
		{"id": "crec0000000000000001", "policy_version": "1", "action": "given", "channel": "signup", "created_at": "2026-11-01 10:00:00"},
		{"id": "crec0000000000000002", "policy_version": "1", "action": "withdrawn", "channel": "settings", "created_at": "2026-11-02 10:00:00"},
		{"id": "crec0000000000000003", "policy_version": "1", "action": "given", "channel": "gate", "created_at": "2026-11-03 10:00:00"},
	} {
		r["user_id"] = userID
		r["purpose"] = "terms_and_privacy"
		_, err = db.Insert(models.ConsentRecordsTable).Rows(r).Executor().Exec()
		require.NoError(t, err, "consent row %d", i)
	}
	before := readConsentRows(t, db)
	require.Len(t, before, 3)

	// The name update writes the users row (below) and kratos traits.name with
	// Postgres jsonb_set, which sqlite can't run. That part keeps every other
	// trait (incl. consent_version) and is covered by
	// TestUpdateKratosIdentityTraitsKeepsEmail (Postgres).
	userModel, err := models.InitUserModel(db, zap.NewNop())
	require.NoError(t, err)
	tx, err := db.Begin()
	require.NoError(t, err)
	require.NoError(t, models.UpdateUserMetadata(tx, models.User{ID: userID, FirstName: "New", LastName: "Person"}))
	require.NoError(t, tx.Commit())

	// The name did change, and the IDs that consent depends on did not.
	updated, err := userModel.GetById(userID)
	require.NoError(t, err)
	require.Equal(t, "New", updated.FirstName)
	require.Equal(t, "Person", updated.LastName)
	require.Equal(t, userID, updated.ID)
	require.Equal(t, kratosID, updated.KratosID.String)

	// consent_records is byte-for-byte the same.
	require.Equal(t, before, readConsentRows(t, db))

	// The latest record (what the consent gate reads) is still "given" for v1.
	latest, err := models.InitConsentRecordModel(db, zap.NewNop()).LatestRecord(userID, "terms_and_privacy")
	require.NoError(t, err)
	require.NotNil(t, latest)
	require.Equal(t, "given", latest.Action)
	require.Equal(t, "1", latest.PolicyVersion)
}
