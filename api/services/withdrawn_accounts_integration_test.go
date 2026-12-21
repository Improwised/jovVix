package services_test

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"path"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/services"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
	"github.com/rs/xid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

// withdrawnDay0 is the day of the withdrawal. It is far in the past on purpose: the job deletes every
// account that is due, so with today's date it would also delete real accounts of a developer's database.
var withdrawnDay0 = time.Date(2001, 1, 1, 10, 0, 0, 0, time.UTC)

type withdrawnFixture struct {
	t      *testing.T
	db     *sql.DB
	svc    *services.WithdrawnAccountService
	kratos map[string]bool // identities that exist
	down   bool            // Kratos answers 503
	onCall func()          // runs while the deletion waits for Kratos
}

// newWithdrawnFixture uses the real database and a stand-in for Kratos. Nothing listens on the SMTP
// port, so every email fails, which must not matter.
func newWithdrawnFixture(t *testing.T) *withdrawnFixture {
	t.Helper()
	dsn := os.Getenv("JOVVIX_TEST_DSN")
	if dsn == "" {
		t.Skip("requires JOVVIX_TEST_DSN")
	}
	sqlDB, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	t.Cleanup(func() { sqlDB.Close() })

	f := &withdrawnFixture{t: t, db: sqlDB, kratos: map[string]bool{}}
	admin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := path.Base(r.URL.Path)
		if f.onCall != nil {
			f.onCall()
		}
		switch {
		case f.down:
			w.WriteHeader(http.StatusServiceUnavailable)
		case r.Method == http.MethodDelete && f.kratos[id]:
			delete(f.kratos, id)
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(admin.Close)

	f.svc, err = services.NewWithdrawnAccountService(goqu.New("postgres", sqlDB), zap.NewNop(), config.AppConfig{
		Kratos: config.KratosConfig{AdminUrl: admin.URL + "/admin"},
		SMTP:   config.SMTPConfig{SmtpHost: "127.0.0.1", SmtpPort: "1", EmailFrom: "test@example.test"},
	})
	require.NoError(t, err)
	return f
}

func (f *withdrawnFixture) exec(query string, args ...any) {
	f.t.Helper()
	_, err := f.db.Exec(query, args...)
	require.NoError(f.t, err, query)
}

func (f *withdrawnFixture) count(query string, args ...any) (n int) {
	f.t.Helper()
	require.NoError(f.t, f.db.QueryRow(query, args...).Scan(&n), query)
	return n
}

func (f *withdrawnFixture) addUser() (id, kratosID string) {
	f.t.Helper()
	id, kratosID = xid.New().String(), uuid.NewString()
	f.exec(`INSERT INTO users(id,first_name,last_name,username,email,kratos_id) VALUES ($1::text,'t','t',$1::text,$2,$3)`,
		id, id+"@example.test", kratosID)
	f.kratos[kratosID] = true
	f.t.Cleanup(func() {
		f.exec(`DELETE FROM users WHERE id=$1`, id)
		f.exec(`DELETE FROM consent_records WHERE user_id=$1`, id)
	})
	return id, kratosID
}

// consent saves a row as the API does and then moves it to the given day.
func (f *withdrawnFixture) consent(userID, action string, day int) {
	f.t.Helper()
	model := models.InitConsentRecordModel(goqu.New("postgres", f.db), zap.NewNop())
	id, err := model.InsertRecord(userID, constants.ConsentPurposeTermsAndPrivacy, "1", action, constants.ConsentChannelSettings)
	require.NoError(f.t, err)
	f.exec(`UPDATE consent_records SET created_at=$1 WHERE id=$2`, withdrawnDay0.AddDate(0, 0, day), id)
}

// run runs the job as if today were the given day after the withdrawal.
func (f *withdrawnFixture) run(day int) (deleted, failed int) {
	f.t.Helper()
	deleted, failed, err := f.svc.DeleteDue(withdrawnDay0.AddDate(0, 0, day))
	require.NoError(f.t, err)
	return deleted, failed
}

func (f *withdrawnFixture) users(id string) int {
	return f.count(`SELECT count(*) FROM users WHERE id=$1`, id)
}

// GitHub #468: 30 days after the withdrawal the user, their quizzes and the login are gone, the consent
// rows stay as proof, and a second run changes nothing.
func TestDeleteWithdrawnAccountAfter30Days(t *testing.T) {
	f := newWithdrawnFixture(t)
	user, kratosID := f.addUser()
	player, _ := f.addUser()
	private, public, question := uuid.NewString(), uuid.NewString(), uuid.NewString()
	session, played := uuid.NewString(), uuid.NewString()
	t.Cleanup(func() {
		f.exec(`DELETE FROM user_quiz_responses WHERE user_played_quiz_id=$1`, played)
		f.exec(`DELETE FROM user_played_quizzes WHERE id=$1`, played)
		f.exec(`DELETE FROM active_quizzes WHERE id=$1`, session)
		f.exec(`DELETE FROM quiz_questions WHERE quiz_id=$1`, private)
		f.exec(`DELETE FROM questions WHERE id=$1`, question)
		f.exec(`DELETE FROM quizzes WHERE id IN ($1,$2)`, private, public)
	})
	f.exec(`INSERT INTO quizzes(id,title,creator_id,is_public) VALUES ($1,'private',$2,false),($3,'public',$2,true)`, private, user, public)
	f.exec(`INSERT INTO questions(id,question,options,answers,duration_in_seconds,type) VALUES ($1,'q','{}','[]',10,1)`, question)
	f.exec(`INSERT INTO quiz_questions(id,quiz_id,question_id) VALUES (gen_random_uuid(),$1,$2)`, private, question)
	f.exec(`INSERT INTO active_quizzes(id,quiz_id,admin_id) VALUES ($1,$2,$3)`, session, private, user)
	f.exec(`INSERT INTO user_played_quizzes(id,user_id,active_quiz_id) VALUES ($1,$2,$3)`, played, player, session)
	f.exec(`INSERT INTO user_quiz_responses(id,user_played_quiz_id,question_id) VALUES (gen_random_uuid(),$1,$2)`, played, question)
	f.consent(user, constants.ConsentActionGiven, -5)
	f.consent(user, constants.ConsentActionWithdrawn, 0)

	// The date shown to the user (delete_on) counts from the same moment as the job.
	withdrawnAt, found, err := models.InitConsentRecordModel(goqu.New("postgres", f.db), zap.NewNop()).WithdrawnAt(user)
	require.NoError(t, err)
	assert.True(t, found && withdrawnAt.Equal(withdrawnDay0), "withdrawn at %s", withdrawnAt)

	deleted, failed := f.run(29)
	assert.Equal(t, []int{0, 0}, []int{deleted, failed}, "day 29")
	assert.Equal(t, 1, f.users(user))

	deleted, failed = f.run(30)
	assert.Equal(t, []int{1, 0}, []int{deleted, failed}, "day 30")
	assert.Equal(t, 0, f.users(user))
	assert.False(t, f.kratos[kratosID], "the Kratos identity is deleted")
	assert.Equal(t, 0, f.count(`SELECT count(*) FROM quizzes WHERE id=$1`, private))
	assert.Equal(t, 0, f.count(`SELECT count(*) FROM questions WHERE id=$1`, question))
	assert.Equal(t, 0, f.count(`SELECT count(*) FROM active_quizzes WHERE id=$1`, session))
	assert.Equal(t, 0, f.count(`SELECT count(*) FROM user_quiz_responses WHERE user_played_quiz_id=$1`, played))
	// Kept: the public quiz without its creator, the other player, and the proof of consent.
	assert.Equal(t, 1, f.count(`SELECT count(*) FROM quizzes WHERE id=$1 AND creator_id IS NULL`, public))
	assert.Equal(t, 1, f.users(player))
	assert.Equal(t, 2, f.count(`SELECT count(*) FROM consent_records WHERE user_id=$1`, user))

	deleted, failed = f.run(31)
	assert.Equal(t, []int{0, 0}, []int{deleted, failed}, "second run")
	assert.Equal(t, 2, f.count(`SELECT count(*) FROM consent_records WHERE user_id=$1`, user))
}

// GitHub #468: agreeing again within the 30 days cancels the deletion.
func TestDeleteWithdrawnAccountKeepsUserWhoAgreedAgain(t *testing.T) {
	f := newWithdrawnFixture(t)
	user, kratosID := f.addUser()
	f.consent(user, constants.ConsentActionWithdrawn, 0)
	f.consent(user, constants.ConsentActionGiven, 10)

	deleted, failed := f.run(31)
	assert.Equal(t, []int{0, 0}, []int{deleted, failed})
	assert.Equal(t, 1, f.users(user))
	assert.True(t, f.kratos[kratosID])
}

// While Kratos is down nothing is half deleted, and the next run finishes the job.
func TestDeleteWithdrawnAccountRetriesAfterKratosFailure(t *testing.T) {
	f := newWithdrawnFixture(t)
	user, kratosID := f.addUser()
	quiz := uuid.NewString()
	t.Cleanup(func() { f.exec(`DELETE FROM quizzes WHERE id=$1`, quiz) })
	f.exec(`INSERT INTO quizzes(id,title,creator_id,is_public) VALUES ($1,'private',$2,false)`, quiz, user)
	f.consent(user, constants.ConsentActionWithdrawn, 0)

	f.down = true
	deleted, failed := f.run(30)
	assert.Equal(t, []int{0, 1}, []int{deleted, failed})
	assert.Equal(t, 1, f.users(user))
	assert.Equal(t, 1, f.count(`SELECT count(*) FROM quizzes WHERE id=$1`, quiz))

	f.down = false
	deleted, failed = f.run(31)
	assert.Equal(t, []int{1, 0}, []int{deleted, failed})
	assert.Equal(t, 0, f.users(user))
	assert.False(t, f.kratos[kratosID])
}

// A user who agrees while their account is being deleted must not be told that it worked.
func TestGiveConsentWhileAccountIsBeingDeleted(t *testing.T) {
	f := newWithdrawnFixture(t)
	user, _ := f.addUser()
	f.consent(user, constants.ConsentActionWithdrawn, 0)

	type answer struct {
		saved bool
		err   error
	}
	answers := make(chan answer, 1)
	f.onCall = func() {
		go func() {
			model := models.InitConsentRecordModel(goqu.New("postgres", f.db), zap.NewNop())
			saved, err := model.GiveConsent(user, "1", constants.ConsentChannelGate)
			answers <- answer{saved, err}
		}()
		select {
		case got := <-answers:
			t.Errorf("did not wait for the deletion: %+v", got)
		case <-time.After(300 * time.Millisecond):
		}
	}

	deleted, failed := f.run(30)
	assert.Equal(t, []int{1, 0}, []int{deleted, failed})
	got := <-answers
	require.NoError(t, got.err)
	assert.False(t, got.saved)
	assert.Equal(t, 0, f.count(`SELECT count(*) FROM consent_records WHERE user_id=$1 AND action='given'`, user))
}
