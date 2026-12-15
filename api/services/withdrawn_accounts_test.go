package services

import (
	"database/sql"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"go.uber.org/zap/zaptest/observer"
)

// day0 is the day of the withdrawal in these tests; day(n) is n days later.
var day0 = time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)

func day(n int) time.Time { return day0.AddDate(0, 0, n) }

// fakeAccounts deletes only the users row and records the calls.
type fakeAccounts struct {
	db       *goqu.Database
	failFor  string
	onDelete func(userID string)
	deleted  []string
	kratos   []string
	mailedTo []string
	mailBody string
	mailErr  error
	mailHang chan struct{} // when set, SendEmail waits until it is closed
}

func (f *fakeAccounts) DeleteUserDataByIdIf(userID, kratosID string, confirm func() (bool, error)) (bool, error) {
	if userID == f.failFor {
		return false, errors.New("kratos is down")
	}
	if ok, err := confirm(); err != nil || !ok {
		return false, err
	}
	if f.onDelete != nil {
		f.onDelete(userID)
	}
	f.deleted = append(f.deleted, userID)
	f.kratos = append(f.kratos, kratosID)
	_, err := f.db.Delete("users").Where(goqu.Ex{"id": userID}).Executor().Exec()
	return err == nil, err
}

func (f *fakeAccounts) SendEmail(to, _, body string) error {
	if f.mailHang != nil {
		<-f.mailHang
		return nil
	}
	f.mailedTo = append(f.mailedTo, to)
	f.mailBody = body
	return f.mailErr
}

func newWithdrawnTest(t *testing.T) (*WithdrawnAccountService, *fakeAccounts) {
	t.Helper()
	sqlDB, err := sql.Open("sqlite3", ":memory:")
	require.NoError(t, err)
	t.Cleanup(func() { sqlDB.Close() })
	sqlDB.SetMaxOpenConns(1) // every ":memory:" connection is its own database
	_, err = sqlDB.Exec(`
		CREATE TABLE users (id text PRIMARY KEY, email text, kratos_id text);
		CREATE TABLE consent_records (id text PRIMARY KEY, user_id text, purpose text,
			policy_version text, action text, channel text, created_at timestamp);`)
	require.NoError(t, err)

	db := goqu.New("sqlite3", sqlDB)
	fake := &fakeAccounts{db: db}
	return &WithdrawnAccountService{
		consentModel: models.InitConsentRecordModel(db, zap.NewNop()),
		userSvc:      fake,
		emailService: fake,
		emailTimeout: time.Second,
		logger:       zap.NewNop(),
	}, fake
}

func addUser(t *testing.T, db *goqu.Database, id string) {
	t.Helper()
	// Padded like the char(50) column in Postgres.
	_, err := db.Insert("users").Rows(goqu.Record{"id": id, "email": id + "@example.test", "kratos_id": "kratos-" + id + "   "}).Executor().Exec()
	require.NoError(t, err)
}

// addConsent saves a consent row; rows saved later get a higher id, as in production.
func addConsent(t *testing.T, db *goqu.Database, userID, action, version string, at time.Time) {
	t.Helper()
	n, err := db.From("consent_records").Count()
	require.NoError(t, err)
	_, err = db.Insert("consent_records").Rows(goqu.Record{
		"id": string(rune('a' + n)), "user_id": userID, "purpose": constants.ConsentPurposeTermsAndPrivacy,
		"policy_version": version, "action": action, "channel": constants.ConsentChannelSettings, "created_at": at,
	}).Executor().Exec()
	require.NoError(t, err)
}

func TestWithdrawnAccountsDue(t *testing.T) {
	const given, withdrawn = constants.ConsentActionGiven, constants.ConsentActionWithdrawn
	type row struct {
		action, version string
		day             int
	}
	tests := []struct {
		name   string
		rows   []row
		runDay int
		due    bool
	}{
		{"never withdrew", []row{{given, "1", -5}}, 400, false},
		{"no consent row", nil, 400, false},
		{"day 29", []row{{given, "1", -5}, {withdrawn, "1", 0}}, 29, false},
		{"day 30", []row{{given, "1", -5}, {withdrawn, "1", 0}}, 30, true},
		{"agreed again on day 10", []row{{withdrawn, "1", 0}, {given, "1", 10}}, 31, false},
		{"agreed again at the same moment", []row{{withdrawn, "1", 0}, {given, "1", 0}}, 31, false},
		{"withdrew, agreed, withdrew on day 20", []row{{withdrawn, "1", 0}, {given, "1", 10}, {withdrawn, "1", 20}}, 49, false},
		{"the same, 30 days after the last withdrawal", []row{{withdrawn, "1", 0}, {given, "1", 10}, {withdrawn, "1", 20}}, 50, true},
		{"withdrew again for a new version on day 20", []row{{withdrawn, "1", 0}, {withdrawn, "2", 20}}, 30, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc, fake := newWithdrawnTest(t)
			addUser(t, fake.db, "u1")
			for _, r := range tc.rows {
				addConsent(t, fake.db, "u1", r.action, r.version, day(r.day))
			}
			accounts, err := svc.Due(day(tc.runDay))
			require.NoError(t, err)
			assert.Equal(t, tc.due, len(accounts) == 1, "%+v", accounts)
		})
	}
}

func TestWithdrawnAccountsDueLeavesOutGuests(t *testing.T) {
	svc, fake := newWithdrawnTest(t)
	_, err := fake.db.Insert("users").Rows(goqu.Record{"id": "guest"}).Executor().Exec()
	require.NoError(t, err)
	addConsent(t, fake.db, "guest", constants.ConsentActionWithdrawn, "1", day0)

	accounts, err := svc.Due(day(31))
	require.NoError(t, err)
	assert.Empty(t, accounts)
}

func TestDeleteDueWithdrawnAccounts(t *testing.T) {
	svc, fake := newWithdrawnTest(t)
	for i, id := range []string{"u1", "u2", "u3"} {
		addUser(t, fake.db, id)
		addConsent(t, fake.db, id, constants.ConsentActionWithdrawn, "1", day0.Add(time.Duration(i)*time.Hour))
	}
	fake.failFor = "u1"
	fake.mailErr = errors.New("smtp is down")

	// One failed account does not stop the others, and a failed email is not a failed deletion.
	deleted, failed, err := svc.DeleteDue(day(31))
	require.NoError(t, err)
	assert.Equal(t, []int{2, 1}, []int{deleted, failed})
	assert.Equal(t, []string{"kratos-u2", "kratos-u3"}, fake.kratos, "Kratos IDs are passed without padding")
	assert.Equal(t, []string{"u2@example.test", "u3@example.test"}, fake.mailedTo)
	assert.Contains(t, fake.mailBody, "did not agree again within 30 days", "the email says why")

	// The next run finishes the failed one only.
	fake.failFor = ""
	deleted, failed, err = svc.DeleteDue(day(32))
	require.NoError(t, err)
	assert.Equal(t, []int{1, 0}, []int{deleted, failed})

	// One more run changes nothing. The consent rows stay as proof.
	deleted, failed, err = svc.DeleteDue(day(33))
	require.NoError(t, err)
	assert.Equal(t, []int{0, 0}, []int{deleted, failed})
	assert.Len(t, fake.mailedTo, 3)
	records, err := fake.db.From("consent_records").Count()
	require.NoError(t, err)
	assert.EqualValues(t, 3, records)
}

func TestDeleteDueSkipsUserWhoAgreesDuringTheRun(t *testing.T) {
	svc, fake := newWithdrawnTest(t)
	for i, id := range []string{"u1", "u2"} {
		addUser(t, fake.db, id)
		addConsent(t, fake.db, id, constants.ConsentActionWithdrawn, "1", day0.Add(time.Duration(i)*time.Hour))
	}
	fake.onDelete = func(string) { addConsent(t, fake.db, "u2", constants.ConsentActionGiven, "1", day(31)) }

	deleted, failed, err := svc.DeleteDue(day(31))
	require.NoError(t, err)
	assert.Equal(t, []int{1, 0}, []int{deleted, failed})
	assert.Equal(t, []string{"u1"}, fake.deleted)
}

// A mail server repeats the address in its error, and one that never answers must not hold up the job.
func TestDeleteDueEmailProblems(t *testing.T) {
	setup := func(t *testing.T) (*WithdrawnAccountService, *fakeAccounts, *observer.ObservedLogs) {
		svc, fake := newWithdrawnTest(t)
		core, logs := observer.New(zap.DebugLevel)
		svc.logger = zap.New(core)
		for _, id := range []string{"u1", "u2"} {
			addUser(t, fake.db, id)
			addConsent(t, fake.db, id, constants.ConsentActionWithdrawn, "1", day0)
		}
		return svc, fake, logs
	}

	t.Run("address is not logged", func(t *testing.T) {
		svc, fake, logs := setup(t)
		fake.mailErr = errors.New("550 <u1@example.test>: recipient address rejected")
		deleted, _, err := svc.DeleteDue(day(31))
		require.NoError(t, err)
		assert.Equal(t, 2, deleted)
		assert.Equal(t, 2, logs.FilterMessageSnippet("email failed").Len())
		for _, entry := range logs.All() {
			assert.NotContains(t, fmt.Sprint(entry.Message, entry.ContextMap()), "@")
		}
	})

	t.Run("server never answers", func(t *testing.T) {
		svc, fake, logs := setup(t)
		svc.emailTimeout = 10 * time.Millisecond
		fake.mailHang = make(chan struct{})
		defer close(fake.mailHang)
		deleted, failed, err := svc.DeleteDue(day(31))
		require.NoError(t, err)
		assert.Equal(t, []int{2, 0}, []int{deleted, failed})
		assert.Equal(t, 2, logs.FilterField(zap.Bool("timeout", true)).Len())
	})
}
