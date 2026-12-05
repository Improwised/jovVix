package models

import (
	"database/sql"
	"testing"

	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	_ "github.com/mattn/go-sqlite3"
	"go.uber.org/zap"
)

func TestDecodeQuizTitle(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{"plain title", "Math Quiz", "Math Quiz"},
		{"literal percent", "100% Math", "100% Math"},
		{"trailing percent", "Discount 50%", "Discount 50%"},
		{"plus signs preserved", "C++ Basics", "C++ Basics"},
		{"percent and plus together", "100% C++ Review", "100% C++ Review"},
		{"legacy percent-encoded spaces", "Maps%20and%20Rivers", "Maps and Rivers"},
		{"empty string", "", ""},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := DecodeQuizTitle(tt.input); got != tt.want {
				t.Fatalf("DecodeQuizTitle(%q) = %q, want %q", tt.input, got, tt.want)
			}
		})
	}
}

func TestQuizModelsHandlePercentAndPlusTitles(t *testing.T) {
	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)

	schema := `
CREATE TABLE quizzes(
	id text PRIMARY KEY,
	title text,
	description text,
	creator_id text,
	is_public boolean,
	category_id text,
	cover_image text,
	created_at timestamp,
	updated_at timestamp
);
CREATE TABLE quiz_questions(quiz_id text, question_id text);
CREATE TABLE quiz_categories(id text PRIMARY KEY, name text);
CREATE TABLE shared_quizzes(id text PRIMARY KEY, quiz_id text, shared_to text, shared_by text, permission text);

INSERT INTO quizzes VALUES
	('00000000-0000-4000-8000-000000000001', '100% Math', NULL, 'owner', 1, NULL, NULL, '2026-11-20 10:00:00', '2026-11-20 10:00:00'),
	('00000000-0000-4000-8000-000000000002', 'C++ Basics', NULL, 'owner', 1, NULL, NULL, '2026-11-20 11:00:00', '2026-11-20 11:00:00'),
	('00000000-0000-4000-8000-000000000003', 'Maps%20and%20Rivers', NULL, 'owner', 1, NULL, NULL, '2026-11-20 12:00:00', '2026-11-20 12:00:00');
INSERT INTO shared_quizzes VALUES
	('s1', '00000000-0000-4000-8000-000000000001', 'colleague@example.com', 'owner', 'edit'),
	('s2', '00000000-0000-4000-8000-000000000002', 'colleague@example.com', 'owner', 'edit'),
	('s3', '00000000-0000-4000-8000-000000000003', 'colleague@example.com', 'owner', 'edit');
`
	if _, err := db.Exec(schema); err != nil {
		t.Fatal(err)
	}

	goquDB := goqu.New("sqlite3", db)
	quizModel := InitQuizModel(goquDB)
	sharedModel := InitSharedQuizzesModel(goquDB, zap.NewNop())

	wantTitles := map[string]string{
		"00000000-0000-4000-8000-000000000001": "100% Math",
		"00000000-0000-4000-8000-000000000002": "C++ Basics",
		"00000000-0000-4000-8000-000000000003": "Maps and Rivers",
	}

	assertList := func(name string, list []QuizWithQuestions, err error) {
		t.Helper()
		if err != nil {
			t.Fatalf("%s returned error: %v", name, err)
		}
		if len(list) != len(wantTitles) {
			t.Fatalf("%s returned %d quizzes, want %d", name, len(list), len(wantTitles))
		}
		for _, q := range list {
			want := wantTitles[q.ID.String()]
			if q.Title != want {
				t.Fatalf("%s quiz %s title = %q, want %q", name, q.ID, q.Title, want)
			}
		}
	}

	adminList, err := quizModel.GetQuizzesByAdmin("owner", false)
	assertList("GetQuizzesByAdmin", adminList, err)

	publicList, err := quizModel.GetPublicQuizzes(false)
	assertList("GetPublicQuizzes", publicList, err)

	sharedList, err := sharedModel.ListSharedQuizzes("", "colleague@example.com")
	assertList("ListSharedQuizzes", sharedList, err)

	for id, want := range wantTitles {
		quiz, err := quizModel.GetQuizById(id)
		if err != nil {
			t.Fatalf("GetQuizById(%s) returned error: %v", id, err)
		}
		if quiz.Title != want {
			t.Fatalf("GetQuizById(%s) title = %q, want %q", id, quiz.Title, want)
		}
	}
}
