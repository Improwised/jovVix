package middlewares

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	fiber "github.com/gofiber/fiber/v2"
	_ "github.com/mattn/go-sqlite3"
	"go.uber.org/zap"
)

// Results carry every correct answer, so they stay closed until the session ends.
func TestVerifyResultsAvailable(t *testing.T) {
	const (
		inLobby = "7a1c2a3e-0000-4000-8000-000000000001"
		running = "7a1c2a3e-0000-4000-8000-000000000002"
		ended   = "7a1c2a3e-0000-4000-8000-000000000003"
		unknown = "7a1c2a3e-0000-4000-8000-000000000009"
	)

	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if _, err = db.Exec(`CREATE TABLE active_quizzes(id text PRIMARY KEY, is_active boolean, activated_to timestamp);
CREATE TABLE user_played_quizzes(id text PRIMARY KEY, active_quiz_id text);
INSERT INTO active_quizzes VALUES('lobby', 0, NULL), ('running', 1, NULL), ('ended', 0, CURRENT_TIMESTAMP);
INSERT INTO user_played_quizzes VALUES('` + inLobby + `', 'lobby'), ('` + running + `', 'running'), ('` + ended + `', 'ended');`); err != nil {
		t.Fatal(err)
	}
	m := Middleware{Db: goqu.New("sqlite3", db), Logger: zap.NewNop()}

	ok := func(c *fiber.Ctx) error { return c.SendStatus(http.StatusOK) }
	app := fiber.New()
	app.Get("/analytics", m.VerifyResultsAvailable, ok)
	app.Get("/played/:"+constants.UserPlayedQuizId, m.VerifyResultsAvailable, ok)
	app.Get("/report", m.VerifySessionEnded, ok)
	app.Get("/report/:"+constants.ActiveQuizId, m.VerifySessionEnded, ok)

	cases := []struct {
		name, id string
		want     int
	}{
		{"not started", inLobby, http.StatusForbidden},
		{"running", running, http.StatusForbidden},
		{"ended", ended, http.StatusOK},
		{"unknown id", unknown, http.StatusForbidden},
		{"malformed id", "not-a-uuid", http.StatusBadRequest},
	}
	for _, tc := range cases {
		for _, url := range []string{"/analytics?" + constants.UserPlayedQuiz + "=" + tc.id, "/played/" + tc.id} {
			res, err := app.Test(httptest.NewRequest(http.MethodGet, url, nil))
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != tc.want {
				t.Errorf("%s, %s: status %d, want %d", tc.name, url, res.StatusCode, tc.want)
			}
		}
	}

	// The host report check takes the session id, not the played quiz id.
	for session, want := range map[string]int{
		"lobby":   http.StatusForbidden,
		"running": http.StatusForbidden,
		"ended":   http.StatusOK,
	} {
		for _, url := range []string{"/report?" + constants.ActiveQuizId + "=" + session, "/report/" + session} {
			res, err := app.Test(httptest.NewRequest(http.MethodGet, url, nil))
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != want {
				t.Errorf("%s: status %d, want %d", url, res.StatusCode, want)
			}
		}
	}
}
