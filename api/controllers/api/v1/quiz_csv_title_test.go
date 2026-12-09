package v1

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

func TestCreateQuizByCsvUnescapesTitleBeforeValidation(t *testing.T) {
	app := fiber.New()
	ctrl := &QuizController{logger: zap.NewNop()}
	app.Post("/quizzes/:"+constants.QuizTitle+"/upload", ctrl.CreateQuizByCsv)

	send := func(rawPath string) (int, string) {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/quizzes/x/upload", nil)
		req.RequestURI = rawPath
		res, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		var body struct {
			Data string `json:"data"`
		}
		_ = json.NewDecoder(res.Body).Decode(&body)
		return res.StatusCode, body.Data
	}

	t.Run("rejects malformed percent-encoding", func(t *testing.T) {
		status, data := send("/quizzes/100%zz/upload")
		if status != http.StatusBadRequest {
			t.Fatalf("got status %d (%q), want 400", status, data)
		}
	})

	t.Run("rejects encoded whitespace-only title", func(t *testing.T) {
		status, data := send("/quizzes/%20%20/upload")
		if status != http.StatusBadRequest || data != constants.QuizTitleRequired {
			t.Fatalf("got status %d %q, want 400 %q", status, data, constants.QuizTitleRequired)
		}
	})

	t.Run("validates decoded length for titles with percent and plus signs", func(t *testing.T) {
		// 45 runes raw, but 71 bytes once URL-path-escaped.
		title := "50% + 50% = 100% Math Quiz for C++ Beginners!"
		status, data := send("/quizzes/" + url.PathEscape(title) + "/upload")
		if status != http.StatusBadRequest {
			t.Fatalf("got status %d, want 400 from missing CSV file", status)
		}
		if data == constants.ErrQuizTitleTooLong || data == constants.QuizTitleRequired {
			t.Fatalf("decoded title %q failed title validation with %q", title, data)
		}
	})
}
