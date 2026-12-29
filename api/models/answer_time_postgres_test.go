package models

import (
	"database/sql"
	"os"
	"strings"
	"testing"

	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
)

// The time an answer took is counted from when the question opened, by the database itself.
func TestCurrentActiveQuestionElapsedPostgres(t *testing.T) {
	dsn := os.Getenv("REPORT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set REPORT_TEST_DATABASE_URL for database test")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	schema := "answer_time_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err = db.Exec("CREATE SCHEMA " + schema + "; SET search_path TO " + schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec("DROP SCHEMA " + schema + " CASCADE")
	const open, old, closed = "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"
	const question = "00000000-0000-4000-8000-0000000000c1"
	if _, err = db.Exec(`CREATE TABLE active_quizzes(id uuid PRIMARY KEY, current_question uuid, is_question_active boolean, question_delivery_time timestamp);
INSERT INTO active_quizzes VALUES
 ('` + open + `','` + question + `',true,now() - interval '12 seconds'),
 ('` + old + `','` + question + `',true,now() - interval '90 days'),
 ('` + closed + `','` + question + `',false,NULL);`); err != nil {
		t.Fatal(err)
	}
	model := &UserPlayedQuizModel{db: goqu.New("postgres", db)}
	id, elapsed, err := model.GetCurrentActiveQuestion(open)
	if err != nil || id.String() != question || elapsed < 12000 || elapsed > 14000 {
		t.Fatalf("open question: %v %d %v", id, elapsed, err)
	}
	if _, elapsed, err = model.GetCurrentActiveQuestion(old); err != nil || elapsed <= 14000 {
		t.Fatalf("a question open for very long: %d %v", elapsed, err)
	}
	if _, _, err = model.GetCurrentActiveQuestion(closed); err != sql.ErrNoRows {
		t.Fatalf("a closed question must take no answer: %v", err)
	}
}
