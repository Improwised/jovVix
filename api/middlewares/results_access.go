package middlewares

import (
	"net/http"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/utils"
	"github.com/doug-martin/goqu/v9"
	fiber "github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

// VerifyResultsAvailable allows a player's results only after their session has
// ended, because the results carry the correct answer to every question. The
// played quiz id comes from the route param or the query string. It does not
// require a login, so guests can still read their own results.
func (m *Middleware) VerifyResultsAvailable(c *fiber.Ctx) error {
	playedQuizId := c.Params(constants.UserPlayedQuizId)
	if playedQuizId == "" {
		playedQuizId = c.Query(constants.UserPlayedQuiz)
	}

	if _, err := uuid.Parse(playedQuizId); err != nil {
		return utils.JSONFail(c, http.StatusBadRequest, "user play quiz should be valid string")
	}

	query := m.Db.From(goqu.T(models.UserPlayedQuizTable).As("p")).
		Join(goqu.T(models.ActiveQuizzesTable).As("aq"), goqu.On(goqu.Ex{"aq.id": goqu.I("p.active_quiz_id")})).
		Where(goqu.I("p.id").Eq(playedQuizId))

	return m.nextIfSessionEnded(c, query)
}

// VerifySessionEnded is the same rule for the host's answer reports, named by the
// active_quiz_id route param or query string. A host of a public quiz can also
// play in it, so being the host is not enough while the session is running.
// Run it after VerifyReportAccess, which validates the id.
func (m *Middleware) VerifySessionEnded(c *fiber.Ctx) error {
	activeQuizId := c.Params(constants.ActiveQuizId)
	if activeQuizId == "" {
		activeQuizId = c.Query(constants.ActiveQuizId)
	}

	query := m.Db.From(goqu.T(models.ActiveQuizzesTable).As("aq")).
		Where(goqu.I("aq.id").Eq(activeQuizId))

	return m.nextIfSessionEnded(c, query)
}

// nextIfSessionEnded continues only when the session selected by query, aliased
// "aq", has ended. A session that has not started yet has no activated_to.
func (m *Middleware) nextIfSessionEnded(c *fiber.Ctx, query *goqu.SelectDataset) error {
	ended, err := query.
		Where(
			goqu.I("aq.is_active").IsFalse(),
			goqu.I("aq.activated_to").IsNotNull(),
		).
		Select(goqu.L("1")).
		Limit(1).
		ScanVal(new(int))
	if err != nil {
		m.Logger.Error("error while checking whether results are available", zap.Error(err))
		return utils.JSONError(c, http.StatusInternalServerError, constants.UnknownError)
	}

	if !ended {
		return utils.JSONFail(c, http.StatusForbidden, constants.ErrResultsNotAvailable)
	}

	return c.Next()
}
