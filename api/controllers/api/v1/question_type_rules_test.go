package v1

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

// Create and update must reject a bad question type or bad multiple answer keys
// before they reach the database, so the controller needs no models here.
func TestQuestionHandlersRejectBadTypeAndAnswers(t *testing.T) {
	ctrl := &QuestionController{logger: zap.NewNop()}
	app := fiber.New()
	app.Post(fmt.Sprintf("/quizzes/:%s/questions", constants.QuizId), ctrl.CreateQuestion)
	app.Put(fmt.Sprintf("/quizzes/:%s/questions/:%s", constants.QuizId, constants.QuestionId), ctrl.UpdateQuestionById)

	body := func(questionType int, answers string) string {
		return fmt.Sprintf(`{"question":"Which are languages?","type":%d,
			"options":{"1":"Go","2":"HTML","3":"Rust","4":"CSS"},"answers":%s,
			"points":10,"duration_in_seconds":30,"question_media":"text","options_media":"text"}`, questionType, answers)
	}
	cases := []struct {
		name    string
		body    string
		wantErr string
	}{
		{"type 3 with one correct answer", body(constants.MultipleAnswer, "[2]"), constants.ErrMultipleAnswerLength},
		{"type 3 with a repeated answer", body(constants.MultipleAnswer, "[1,1,3]"), "repeated"},
		{"unknown type", body(7, "[1]"), constants.ErrQuestionType},
	}
	requests := map[string]func(string) *http.Request{
		"create": func(b string) *http.Request {
			return httptest.NewRequest(http.MethodPost, "/quizzes/q1/questions", strings.NewReader(b))
		},
		"update": func(b string) *http.Request {
			return httptest.NewRequest(http.MethodPut, "/quizzes/q1/questions/x1", strings.NewReader(b))
		},
	}
	for route, newRequest := range requests {
		for _, c := range cases {
			t.Run(route+": "+c.name, func(t *testing.T) {
				req := newRequest(c.body)
				req.Header.Set("Content-Type", "application/json")
				resp, err := app.Test(req)
				if err != nil {
					t.Fatal(err)
				}
				raw, _ := io.ReadAll(resp.Body)
				if resp.StatusCode != http.StatusBadRequest {
					t.Fatalf("status %d, want 400: %s", resp.StatusCode, raw)
				}
				var got struct {
					Data string `json:"data"`
				}
				_ = json.Unmarshal(raw, &got)
				if !strings.Contains(got.Data, c.wantErr) {
					t.Fatalf("message %q, want it to contain %q", got.Data, c.wantErr)
				}
			})
		}
	}
}
