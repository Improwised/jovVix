package models

import (
	"database/sql"
	"os"
	"reflect"
	"testing"

	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	_ "github.com/lib/pq"
)

// Uses session-local tables, leaving the target database unchanged.
func TestTrendingPublicQuizzesPostgres(t *testing.T) {
	dsn := os.Getenv("TRENDING_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set TRENDING_TEST_POSTGRES_DSN to run against PostgreSQL")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`
CREATE TEMP TABLE quizzes (id uuid, title text, description text, creator_id text, is_public boolean, category_id uuid, cover_image text, created_at timestamp, updated_at timestamp);
CREATE TEMP TABLE quiz_categories (id uuid, name text);
CREATE TEMP TABLE quiz_questions (quiz_id uuid, question_id uuid);
CREATE TEMP TABLE active_quizzes (id uuid, quiz_id uuid);
CREATE TEMP TABLE user_played_quizzes (id uuid, active_quiz_id uuid, is_host boolean, created_at timestamp);
INSERT INTO quizzes SELECT ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid, 'Quiz ' || n, NULL, NULL, n <> 8, NULL, NULL, CURRENT_TIMESTAMP - (n || ' days')::interval, CURRENT_TIMESTAMP FROM generate_series(1,8) n;
INSERT INTO active_quizzes SELECT id, id FROM quizzes;
-- Quiz 1 has three real recent plays. Quiz 2 has two, plus hosts and old plays.
INSERT INTO user_played_quizzes SELECT gen_random_uuid(), ('00000000-0000-4000-8000-' || lpad(q::text,12,'0'))::uuid, host, CURRENT_TIMESTAMP - (days || ' days')::interval FROM (VALUES (1,false,1),(1,false,2),(1,false,29),(2,false,1),(2,false,2),(2,true,1),(2,true,1),(2,false,31),(2,false,31),(3,false,1),(8,false,1),(8,false,1),(8,false,1),(8,false,1)) AS p(q,host,days);
`)
	if err != nil {
		t.Fatal(err)
	}
	quizzes, err := InitQuizModel(goqu.New("postgres", db)).GetPublicQuizzes(true)
	if err != nil {
		t.Fatal(err)
	}
	got := make([]string, 0, len(quizzes))
	for _, q := range quizzes {
		got = append(got, q.Title)
	}
	want := []string{"Quiz 1", "Quiz 2", "Quiz 3", "Quiz 4", "Quiz 5", "Quiz 6"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("trending order = %v; want %v", got, want)
	}
}
