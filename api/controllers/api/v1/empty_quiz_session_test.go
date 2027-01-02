package v1

import (
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	_ "github.com/mattn/go-sqlite3"
	"go.uber.org/zap"
)

func TestStartQuizNeedsQuestions(t *testing.T) {
	const quizID = "00000000-0000-4000-8000-000000000001"

	for _, path := range []string{"demo_session", "public_session"} {
		for _, tc := range []struct {
			name      string
			questions int
			status    int
			sessions  int
		}{
			{"no questions", 0, fiber.StatusBadRequest, 0},
			{"one question", 1, fiber.StatusAccepted, 1},
		} {
			t.Run(path+"/"+tc.name, func(t *testing.T) {
				db, err := sql.Open("sqlite3", ":memory:")
				if err != nil {
					t.Fatal(err)
				}
				defer db.Close()
				db.SetMaxOpenConns(1)
				if _, err = db.Exec(`
CREATE TABLE quizzes(id text PRIMARY KEY, title text, description text, creator_id text, is_public boolean, category_id text, cover_image text, created_at timestamp, updated_at timestamp);
CREATE TABLE quiz_questions(quiz_id text, question_id text, next_question text, created_at timestamp);
CREATE TABLE active_quizzes(id text PRIMARY KEY, title text, quiz_id text, admin_id text, activated_to timestamp, activated_from timestamp, is_active boolean DEFAULT false, is_solo boolean DEFAULT false, updated_at timestamp);
CREATE TABLE active_quiz_questions(id text, question_id text, active_quiz_id text, order_no int, next_question text);
INSERT INTO quizzes VALUES('` + quizID + `', 'Trivia', NULL, 'host', true, NULL, NULL, '2026-12-01 10:00:00', '2026-12-01 10:00:00');`); err != nil {
					t.Fatal(err)
				}
				for range tc.questions {
					if _, err = db.Exec(`INSERT INTO quiz_questions VALUES(?, ?, NULL, '2026-12-01 10:00:00')`, quizID, uuid.NewString()); err != nil {
						t.Fatal(err)
					}
				}

				gdb := goqu.New("sqlite3", db)
				ctrl := &QuizController{
					quizModel:       models.InitQuizModel(gdb),
					activeQuizModel: models.InitActiveQuizModel(gdb, zap.NewNop()),
					logger:          zap.NewNop(),
				}
				app := fiber.New()
				app.Use(func(c *fiber.Ctx) error {
					c.Locals(constants.ContextUid, "host")
					return c.Next()
				})
				app.Post("/:"+constants.QuizId+"/demo_session", ctrl.GenerateDemoSession)
				app.Post("/:"+constants.QuizId+"/public_session", ctrl.GeneratePublicSession)

				res, err := app.Test(httptest.NewRequest("POST", "/"+quizID+"/"+path, nil))
				if err != nil {
					t.Fatal(err)
				}
				defer res.Body.Close()
				var body struct{ Data string }
				if err = json.NewDecoder(res.Body).Decode(&body); err != nil {
					t.Fatal(err)
				}
				if res.StatusCode != tc.status {
					t.Fatalf("status = %d (%q), want %d", res.StatusCode, body.Data, tc.status)
				}
				if tc.questions == 0 && body.Data != "This quiz has no questions yet, so it can't be started." {
					t.Errorf("message = %q", body.Data)
				}
				var sessions int
				if err = db.QueryRow(`SELECT COUNT(*) FROM active_quizzes`).Scan(&sessions); err != nil {
					t.Fatal(err)
				}
				if sessions != tc.sessions {
					t.Errorf("sessions created = %d, want %d", sessions, tc.sessions)
				}
			})
		}
	}
}
