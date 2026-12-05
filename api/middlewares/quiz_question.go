package middlewares

import (
	"net/http"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/utils"
	"github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

// VerifyQuestionInQuiz allows the request only when the question named in the
// route belongs to the quiz named in the route. QuizPermission checks the quiz
// alone, so without this a user could pair their own quiz id with any other
// question id. Run it after QuizPermission.
func (m *Middleware) VerifyQuestionInQuiz(c *fiber.Ctx) error {
	questionId := c.Params(constants.QuestionId)
	if _, err := uuid.Parse(questionId); err != nil {
		return utils.JSONFail(c, http.StatusBadRequest, "question id should be valid string")
	}

	found, err := m.Db.From(constants.QuizQuestionsTable).
		Where(goqu.Ex{
			"quiz_id":     c.Params(constants.QuizId),
			"question_id": questionId,
		}).
		Select(goqu.L("1")).
		Limit(1).
		ScanVal(new(int))
	if err != nil {
		m.Logger.Error("error while checking that the question belongs to the quiz", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.UnknownError)
	}

	// The same answer for another quiz's question and a missing one, so the
	// response does not reveal which question ids exist.
	if !found {
		return utils.JSONFail(c, http.StatusNotFound, constants.ErrQuestionNotInQuiz)
	}

	return c.Next()
}
