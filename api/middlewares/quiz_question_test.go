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

// A user's rights on a quiz must not reach questions of any other quiz.
func TestVerifyQuestionInQuiz(t *testing.T) {
	const (
		ownQuiz       = "8b1c2a3e-0000-4000-8000-000000000001"
		ownQuestion   = "8b1c2a3e-0000-4000-8000-000000000011"
		otherQuestion = "8b1c2a3e-0000-4000-8000-000000000012"
		unknown       = "8b1c2a3e-0000-4000-8000-000000000099"
	)

	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	if _, err = db.Exec(`CREATE TABLE quiz_questions(quiz_id text, question_id text);
INSERT INTO quiz_questions VALUES('` + ownQuiz + `', '` + ownQuestion + `'), ('other-quiz', '` + otherQuestion + `');`); err != nil {
		t.Fatal(err)
	}
	m := Middleware{Db: goqu.New("sqlite3", db), Logger: zap.NewNop()}

	app := fiber.New()
	app.All("/quizzes/:"+constants.QuizId+"/questions/:"+constants.QuestionId, m.VerifyQuestionInQuiz,
		func(c *fiber.Ctx) error { return c.SendStatus(http.StatusOK) })

	cases := []struct {
		name, question string
		want           int
	}{
		{"own question", ownQuestion, http.StatusOK},
		{"another quiz's question", otherQuestion, http.StatusNotFound},
		{"unknown question", unknown, http.StatusNotFound},
		{"malformed id", "not-a-uuid", http.StatusBadRequest},
	}
	for _, tc := range cases {
		for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodDelete} {
			res, err := app.Test(httptest.NewRequest(method, "/quizzes/"+ownQuiz+"/questions/"+tc.question, nil))
			if err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != tc.want {
				t.Errorf("%s %s: status %d, want %d", method, tc.name, res.StatusCode, tc.want)
			}
		}
	}
}
