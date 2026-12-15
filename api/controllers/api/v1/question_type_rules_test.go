package v1

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

func TestQuestionHandlersRejectUnsupportedTypes(t *testing.T) {
	ctrl := &QuestionController{logger: zap.NewNop()}
	app := fiber.New()
	app.Post(fmt.Sprintf("/quizzes/:%s/questions", constants.QuizId), ctrl.CreateQuestion)
	app.Put(fmt.Sprintf("/quizzes/:%s/questions/:%s", constants.QuizId, constants.QuestionId), ctrl.UpdateQuestionById)

	for _, route := range []struct{ method, path string }{
		{http.MethodPost, "/quizzes/q1/questions"},
		{http.MethodPut, "/quizzes/q1/questions/x1"},
	} {
		for _, questionType := range []int{3, 7} {
			t.Run(fmt.Sprintf("%s/type-%d", route.method, questionType), func(t *testing.T) {
				body := fmt.Sprintf(`{"question":"Question?","type":%d,"options":{"1":"A","2":"B"},"answers":[1,2],"points":10,"duration_in_seconds":30,"question_media":"text","options_media":"text"}`, questionType)
				req := httptest.NewRequest(route.method, route.path, strings.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				resp, err := app.Test(req)
				if err != nil {
					t.Fatal(err)
				}
				defer resp.Body.Close()
				if resp.StatusCode != http.StatusBadRequest {
					t.Fatalf("status %d, want 400", resp.StatusCode)
				}
			})
		}
	}
}
