package models

import (
	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
)

type FinalScoreBoardAdmin struct {
	Rank         int    `db:"rank" json:"rank"`
	UserName     string `db:"username" json:"username"`
	FirstName    string `db:"first_name" json:"firstname"`
	Score        int    `db:"score,omitempty" json:"score"`
	ResponseTime int    `db:"response_time,omitempty" json:"response_time"`
	ImageKey     string `json:"img_key,omitempty" db:"img_key"`
	Team         *int   `json:"team,omitempty" db:"team"`
}

type FinalScoreBoardAdminModel struct {
	db *goqu.Database
}

func InitFinalScoreBoardAdminModel(goqu *goqu.Database) (FinalScoreBoardAdminModel, error) {
	return FinalScoreBoardAdminModel{
		db: goqu,
	}, nil
}

// GetScoreForAdmin to send final score after quiz over

func (model *FinalScoreBoardAdminModel) GetScoreForAdmin(activeQuizId string) ([]FinalScoreBoardAdmin, error) {
	var finalScoreBoardData []FinalScoreBoardAdmin

	UserQuizResponseTable := "user_quiz_responses"
	UserPlayedQuizTable := "user_played_quizzes"

	err := model.db.
		From(goqu.T("users")).
		Select(
			goqu.I(constants.UsersTable+".username"),
			goqu.L("COALESCE(user_played_quizzes.player_name, users.first_name)").As("first_name"),
			goqu.I(constants.UsersTable+".img_key"),
			goqu.I("user_played_quizzes.team"),
			goqu.SUM("user_quiz_responses.calculated_score").As("score"),
			goqu.SUM("user_quiz_responses.response_time").As("response_time"),
			goqu.DENSE_RANK().Over(goqu.W().OrderBy(goqu.SUM("user_quiz_responses.calculated_score").Desc())).As("rank"),
		).
		InnerJoin(goqu.T("user_played_quizzes"), goqu.On(goqu.I("users.id").Eq(goqu.I("user_played_quizzes.user_id")))).
		InnerJoin(goqu.T("active_quizzes"), goqu.On(goqu.I("user_played_quizzes.active_quiz_id").Eq(goqu.I("active_quizzes.id")))).
		InnerJoin(goqu.T("quizzes"), goqu.On(goqu.I("active_quizzes.quiz_id").Eq(goqu.I("quizzes.id")))).
		InnerJoin(goqu.T("quiz_questions"), goqu.On(goqu.I("quizzes.id").Eq(goqu.I("quiz_questions.quiz_id")))).
		InnerJoin(goqu.T("questions"), goqu.On(goqu.I("quiz_questions.question_id").Eq(goqu.I("questions.id")))).
		InnerJoin(goqu.T("user_quiz_responses"), goqu.On(goqu.I("questions.id").Eq(goqu.I("user_quiz_responses.question_id")))).
		Where(goqu.Ex{
			UserQuizResponseTable + ".user_played_quiz_id": goqu.I(UserPlayedQuizTable + ".id"),
			UserPlayedQuizTable + ".active_quiz_id":        activeQuizId,
			UserPlayedQuizTable + ".is_host":               false,
		}).
		GroupBy(goqu.I("users.id"), goqu.I("user_played_quizzes.player_name"), goqu.I("user_played_quizzes.team")).
		ScanStructs(&finalScoreBoardData)

	if err != nil {
		return nil, err
	}

	return finalScoreBoardData, nil
}
