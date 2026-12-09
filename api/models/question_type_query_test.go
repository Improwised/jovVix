package models

import (
	"database/sql"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	"github.com/google/uuid"
	_ "github.com/mattn/go-sqlite3"
	"go.uber.org/zap"
)

// The player screen picks one-tap or select-all answering from the question type,
// so both queries that feed the question message must read it.
func TestQuestionQueriesReadTheType(t *testing.T) {
	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)

	session, quiz, question := uuid.New(), uuid.New(), uuid.New()
	for _, statement := range []string{
		`CREATE TABLE questions(id text, type int, question text, options text, answers text, points int,
			duration_in_seconds int, question_media text, options_media text, resource text,
			created_at timestamp, updated_at timestamp)`,
		`CREATE TABLE active_quizzes(id text, invitation_code int, quiz_id text, current_question text,
			is_question_active boolean, question_delivery_time timestamp)`,
		`CREATE TABLE active_quiz_questions(active_quiz_id text, question_id text, order_no int)`,
	} {
		if _, err := db.Exec(statement); err != nil {
			t.Fatal(err)
		}
	}
	mustExec := func(query string, args ...any) {
		if _, err := db.Exec(query, args...); err != nil {
			t.Fatal(err)
		}
	}
	mustExec(`INSERT INTO questions VALUES(?, 3, 'Which are languages?', '{"1":"Go","2":"HTML","3":"Rust"}', '[1,3]',
		10, 30, 'text', 'text', '', '2026-12-06 00:00:00', '2026-12-06 00:00:00')`, question.String())
	mustExec(`INSERT INTO active_quizzes VALUES(?, 123456, ?, NULL, NULL, NULL)`, session.String(), quiz.String())
	mustExec(`INSERT INTO active_quiz_questions VALUES(?, ?, 1)`, session.String(), question.String())

	gdb := goqu.New("sqlite3", db)

	shared, _, err := InitQuizModel(gdb).GetSharedQuestions(123456)
	if err != nil {
		t.Fatalf("GetSharedQuestions: %v", err)
	}
	if len(shared) != 1 || shared[0].Type != constants.MultipleAnswer {
		t.Fatalf("GetSharedQuestions type: got %+v, want one question of type %d", shared, constants.MultipleAnswer)
	}

	current, err := InitQuestionModel(gdb, zap.NewNop()).GetCurrentQuestion(question)
	if err != nil {
		t.Fatalf("GetCurrentQuestion: %v", err)
	}
	if current.Type != constants.MultipleAnswer {
		t.Fatalf("GetCurrentQuestion type: got %d, want %d", current.Type, constants.MultipleAnswer)
	}
}
