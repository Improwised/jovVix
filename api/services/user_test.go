package services

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Improwised/jovvix/api/config"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	_ "github.com/mattn/go-sqlite3"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

// kratosNotFound is the reply of the Kratos admin API (v1.0.0) for an identity that does not exist.
const kratosNotFound = `{"error":{"code":404,"status":"Not Found","message":"Unable to locate the resource"}}`

func TestDeleteKratosIdentityUsesAdminURL(t *testing.T) {
	var gotMethod, gotPath string
	admin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod, gotPath = r.Method, r.URL.Path
		w.WriteHeader(http.StatusNoContent)
	}))
	defer admin.Close()

	// Trailing slash as in api/.env.example must not produce "//identities".
	err := deleteKratosIdentity(admin.URL+"/admin/", "8a6c1f6e-0000-4000-8000-000000000001")

	assert.NoError(t, err)
	assert.Equal(t, http.MethodDelete, gotMethod)
	assert.Equal(t, "/admin/identities/8a6c1f6e-0000-4000-8000-000000000001", gotPath)
}

func TestUserServiceDeleteIdentityUsesAdminURLNotPublic(t *testing.T) {
	var adminHits, publicHits int
	admin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		adminHits++
		w.WriteHeader(http.StatusNoContent)
	}))
	defer admin.Close()
	public := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		publicHits++
		w.WriteHeader(http.StatusNoContent)
	}))
	defer public.Close()

	userSvc := &UserService{config: config.AppConfig{Kratos: config.KratosConfig{
		BaseUrl:  public.URL,
		AdminUrl: admin.URL + "/admin",
	}}}

	assert.NoError(t, userSvc.deleteIdentity("some-id"))
	assert.Equal(t, 1, adminHits)
	assert.Equal(t, 0, publicHits, "identity deletion must not go through the public Kratos URL")
}

func TestDeleteKratosIdentityRefusesRedirectAndMissingURL(t *testing.T) {
	elsewhereHit := false
	elsewhere := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		elsewhereHit = true
		w.WriteHeader(http.StatusNoContent)
	}))
	defer elsewhere.Close()
	// Kratos's public port answers /admin/* like this.
	redirecting := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Location", elsewhere.URL+"/admin/identities/some-id")
		w.WriteHeader(http.StatusTemporaryRedirect)
	}))
	defer redirecting.Close()

	assert.Error(t, deleteKratosIdentity(redirecting.URL+"/admin", "some-id"))
	assert.False(t, elsewhereHit, "the delete request must not follow a redirect")
	assert.Error(t, deleteKratosIdentity("  ", "some-id"))
}

func TestDeleteKratosIdentityNotFound(t *testing.T) {
	for name, tc := range map[string]struct {
		status  int
		body    string
		wantErr bool
	}{
		"already deleted in Kratos":      {http.StatusNotFound, kratosNotFound, false},
		"wrong URL, plain 404 page":      {http.StatusNotFound, "404 page not found", true},
		"wrong service, other JSON 404":  {http.StatusNotFound, `{"status":"fail","data":"not found"}`, true},
		"Kratos fails":                   {http.StatusInternalServerError, `{"error":{"code":500}}`, true},
		"404 code in a different status": {http.StatusBadGateway, kratosNotFound, true},
	} {
		t.Run(name, func(t *testing.T) {
			admin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer admin.Close()

			err := deleteKratosIdentity(admin.URL+"/admin", "some-id")
			assert.Equal(t, tc.wantErr, err != nil, "error: %v", err)
		})
	}
}

// Kratos deletes the identity, then our commit fails: the caller must get an error, the account must
// still be there, and a second try must finish although Kratos now answers 404.
func TestDeleteUserDataByIdReportsFailedCommitAndCanRetry(t *testing.T) {
	sqlDB, err := sql.Open("sqlite3", ":memory:?_foreign_keys=1")
	require.NoError(t, err)
	defer sqlDB.Close()
	sqlDB.SetMaxOpenConns(1) // every ":memory:" connection is its own database

	// Only the columns the deletion reads. The deferred key on "blocker" is checked at commit, so
	// every statement succeeds and only the commit fails.
	_, err = sqlDB.Exec(`
		CREATE TABLE users (id text PRIMARY KEY, email text, kratos_id text);
		CREATE TABLE quizzes (id text PRIMARY KEY, creator_id text, is_public boolean);
		CREATE TABLE shared_quizzes (id text, quiz_id text, shared_by text, shared_to text);
		CREATE TABLE active_quizzes (id text, admin_id text, room_id text);
		CREATE TABLE active_quiz_questions (id text, active_quiz_id text);
		CREATE TABLE quiz_rooms (id text, admin_id text);
		CREATE TABLE quiz_room_members (room_id text, user_id text);
		CREATE TABLE user_played_quizzes (id text, user_id text, active_quiz_id text);
		CREATE TABLE user_quiz_responses (id text, user_played_quiz_id text);
		CREATE TABLE blocker (user_id text REFERENCES users(id) DEFERRABLE INITIALLY DEFERRED);
		INSERT INTO users VALUES ('user-1', 'gone@example.test', 'kratos-1');
		INSERT INTO blocker VALUES ('user-1');`)
	require.NoError(t, err)

	identityExists := true
	admin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if identityExists {
			identityExists = false
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(kratosNotFound))
	}))
	defer admin.Close()

	svc, err := NewUserService(goqu.New("postgres", sqlDB), zap.NewNop(),
		config.AppConfig{Kratos: config.KratosConfig{AdminUrl: admin.URL + "/admin"}})
	require.NoError(t, err)
	users := func() (n int) {
		require.NoError(t, sqlDB.QueryRow(`SELECT count(*) FROM users`).Scan(&n))
		return n
	}

	require.ErrorContains(t, svc.DeleteUserDataById("user-1", "kratos-1"), "failed to commit")
	assert.False(t, identityExists)
	assert.Equal(t, 1, users(), "the account is still there after a failed commit")

	_, err = sqlDB.Exec(`DELETE FROM blocker`)
	require.NoError(t, err)
	require.NoError(t, svc.DeleteUserDataById("user-1", "kratos-1"))
	assert.Equal(t, 0, users())
}
