package models

import (
	"database/sql"
	"fmt"
	"math"
	"os"
	"strings"
	"testing"

	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
)

// The report pages: questions come back in the order they were asked, and a question
// that was skipped (stored as -1) does not pull the average answer time down.
func TestReportOrderAndAveragePostgres(t *testing.T) {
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
	schema := "report_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err = db.Exec("CREATE SCHEMA " + schema + "; SET search_path TO " + schema); err != nil {
		t.Fatal(err)
	}
	defer db.Exec("DROP SCHEMA " + schema + " CASCADE")
	const quiz = "00000000-0000-4000-8000-0000000000c1"
	const session, ann, ben = "00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000b1"
	if _, err = db.Exec(`CREATE TABLE users(id text PRIMARY KEY, username text, first_name text, img_key text);
CREATE TABLE quizzes(id uuid PRIMARY KEY, title text);
CREATE TABLE quiz_rooms(id uuid PRIMARY KEY, code int);
CREATE TABLE active_quizzes(id uuid PRIMARY KEY, quiz_id uuid, admin_id text, room_id uuid, activated_from timestamp, activated_to timestamp);
CREATE TABLE questions(id uuid PRIMARY KEY, question text, options json, answers json, question_media text DEFAULT 'text', options_media text DEFAULT 'text', resource text DEFAULT '', points int DEFAULT 1, type int DEFAULT 1, duration_in_seconds int DEFAULT 30);
CREATE TABLE active_quiz_questions(active_quiz_id uuid, question_id uuid, order_no int);
CREATE TABLE user_played_quizzes(id uuid PRIMARY KEY, user_id text, active_quiz_id uuid, player_name text, is_host boolean DEFAULT false);
CREATE TABLE user_quiz_responses(id uuid DEFAULT gen_random_uuid(), user_played_quiz_id uuid, question_id uuid, answers json, calculated_score int DEFAULT 0, calculated_points int DEFAULT 0, is_attend boolean DEFAULT false, response_time int DEFAULT -1, option_order json);
INSERT INTO users VALUES ('a','ann','Ann'),('b','ben','Ben');
INSERT INTO quizzes VALUES ('` + quiz + `','Colours');
INSERT INTO quiz_rooms VALUES ('` + session + `',123456);
INSERT INTO active_quizzes VALUES ('` + session + `','` + quiz + `','host','` + session + `','2026-12-01 10:00','2026-12-01 10:05');
INSERT INTO questions(id,question,options,answers) SELECT ('00000000-0000-4000-8000-00000000001'||n)::uuid, 'Question '||n, '{"1":"Yes","2":"No"}', '[1]' FROM generate_series(3,1,-1) n;
INSERT INTO active_quiz_questions SELECT '` + session + `', ('00000000-0000-4000-8000-00000000001'||n)::uuid, n FROM generate_series(1,3) n;
INSERT INTO user_played_quizzes(id,user_id,active_quiz_id) VALUES ('` + ann + `','a','` + session + `'),('` + ben + `','b','` + session + `');
-- Stored in another order than asked. Ben skips question 2, and nobody answers question 3.
INSERT INTO user_quiz_responses(user_played_quiz_id,question_id,answers,is_attend,response_time) VALUES
 ('` + ann + `','00000000-0000-4000-8000-000000000013',NULL,false,-1),
 ('` + ann + `','00000000-0000-4000-8000-000000000011','[1]',true,4000),
 ('` + ann + `','00000000-0000-4000-8000-000000000012','[2]',true,9000),
 ('` + ben + `','00000000-0000-4000-8000-000000000012',NULL,false,-1),
 ('` + ben + `','00000000-0000-4000-8000-000000000013',NULL,false,-1),
 ('` + ben + `','00000000-0000-4000-8000-000000000011','[1]',true,6000);`); err != nil {
		t.Fatal(err)
	}
	gdb := goqu.New("postgres", db)

	played := &UserPlayedQuizModel{db: gdb}
	for _, player := range []string{ann, ben} {
		rows, err := played.ListUserPlayedQuizesWithQuestionById(player)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, row := range rows {
			got = append(got, row.Question)
		}
		if strings.Join(got, ",") != "Question 1,Question 2,Question 3" {
			t.Fatalf("player %s sees %v, want the order they were asked in", player, got)
		}
	}

	// Beside each answer: the player's name for this quiz, the time allowed and how the room did.
	if _, err = db.Exec(`UPDATE user_played_quizzes SET player_name='Benny' WHERE user_id='b'`); err != nil {
		t.Fatal(err)
	}
	rows, err := played.ListUserPlayedQuizesWithQuestionById(ben)
	if err != nil {
		t.Fatal(err)
	}
	for i, want := range []struct {
		right int
		avg   float64
	}{{2, 5000}, {0, 9000}, {0, 0}} {
		got := rows[i]
		if got.PlayerName != "Benny" || got.Duration != 30 || got.RoomPlayers != 2 || got.RoomCorrect != want.right || got.RoomAvgTime != want.avg {
			t.Errorf("question %d: %+v, want %+v", i+1, got, want)
		}
	}

	if _, err = db.Exec(`UPDATE user_quiz_responses SET calculated_score=700 WHERE answers::text='[1]'`); err != nil {
		t.Fatal(err)
	}
	combined, err := InitQuizModel(gdb).GetCombinedReport(quiz, "host", nil)
	if err != nil {
		t.Fatal(err)
	}
	if s := combined.Sessions[0]; s.Participants != 2 || s.Questions != 3 || s.Correct != 2 {
		t.Errorf("combined session %+v, want 2 players, 3 questions, 2 correct", s)
	}

	// The second tab of a player who saw the options the other way round.
	if _, err = db.Exec(`UPDATE user_quiz_responses SET option_order='{"1":2,"2":1}' WHERE user_played_quiz_id='` + ann + `'`); err != nil {
		t.Fatal(err)
	}
	responses := InitUserQuizResponseModel(gdb)
	for question, want := range map[string]string{"11": "[2]", "12": "[1]", "13": "[]"} {
		keys, err := responses.GetSubmittedKeys(uuid.MustParse(ann), uuid.MustParse("00000000-0000-4000-8000-0000000000"+question))
		if err != nil {
			t.Fatal(err)
		}
		if got := fmt.Sprint(keys); got != want {
			t.Errorf("question %s: submitted keys %s, want %s", question, got, want)
		}
	}

	analysis, err := InitQuizModel(gdb).GetQuizAnalysis(session)
	if err != nil {
		t.Fatal(err)
	}
	if len(analysis) != 3 {
		t.Fatalf("got %d questions, want 3", len(analysis))
	}
	for i, want := range []float64{5000, 9000, 0} {
		if analysis[i].RoomCode == nil || *analysis[i].RoomCode != 123456 {
			t.Errorf("question %d has no room code", i+1)
		}
		if math.Abs(float64(analysis[i].AvgResponseTime)-want) > 0.01 {
			t.Errorf("question %d: average %v ms, want %v", i+1, analysis[i].AvgResponseTime, want)
		}
	}

	// The reports list and the chart above it. Question 3 is made a survey: it has no right answer.
	if _, err = db.Exec(`CREATE TABLE shared_quizzes(quiz_id uuid, shared_to text);
ALTER TABLE users ADD COLUMN email text;
ALTER TABLE quizzes ADD COLUMN creator_id text, ADD COLUMN description text;
UPDATE questions SET type=2 WHERE question='Question 3'`); err != nil {
		t.Fatal(err)
	}
	quizzes := InitQuizModel(gdb)
	started := ReportFilter{Date: "2026-12-01T10:00:00.000Z", To: "2026-12-01T10:00:01.000Z"}
	list, _, err := quizzes.ListQuizzesAnalysis(started, "desc", "accuracy", "host", 1)
	if err != nil || len(list) != 1 {
		t.Fatalf("list: %+v %v", list, err)
	}
	row := list[0]
	if row.Accuracy == nil || *row.Accuracy != 50 {
		t.Errorf("accuracy %v, want 50 with the survey left out", row.Accuracy)
	}
	// Ann and Ben both have 700: the names decide.
	if row.Winner == nil || *row.Winner != "Ann" {
		t.Errorf("winner %v", row.Winner)
	}
	bars, err := quizzes.ListReportBars(started, "desc", "title", "host")
	if err != nil || len(bars) != 1 || bars[0].Participants != 2 || *bars[0].Accuracy != 50 || bars[0].Started == nil {
		t.Errorf("bars %+v %v", bars, err)
	}
	if bars, err = quizzes.ListReportBars(ReportFilter{To: started.Date}, "", "", "host"); err != nil || len(bars) != 0 {
		t.Errorf("the end of a period is not part of it: %+v %v", bars, err)
	}
}
