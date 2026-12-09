package models

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	quizUtilsHelper "github.com/Improwised/jovvix/api/helpers/utils"
	"github.com/Improwised/jovvix/api/pkg/structs"
	"github.com/doug-martin/goqu/v9"
	"github.com/doug-martin/goqu/v9/exp"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

const ActiveQuizQuestionsTable = "active_quiz_questions"

type ActiveQuizQuestions struct {
	ID            uuid.UUID `json:"id" db:"id"`
	QuestionID    uuid.UUID `json:"question_id" db:"question_id"`
	NextQuestion  uuid.UUID `json:"next_question" db:"next_question"`
	QuizSessionID uuid.UUID `json:"active_quiz_id" db:"active_quiz_id"`
	OrderNo       int       `json:"order_no" db:"order_no"`
	CreatedAt     time.Time `json:"created_at" db:"created_at"`
	UpdatedAt     time.Time `json:"updated_at" db:"updated_at"`
}

const QuestionTable = "questions"

type Question struct {
	ID                uuid.UUID         `json:"id" db:"id"`
	QuizId            uuid.UUID         `json:"quiz_id" db:"quiz_id"`
	Question          string            `json:"question" db:"question"`
	Type              int               `json:"type" db:"type"`
	Options           map[string]string `json:"options" db:"options"`
	Answers           []int             `json:"answers" db:"answers,omitempty"`
	Points            int16             `json:"points,omitempty" db:"points,omitempty"`
	DurationInSeconds int               `json:"duration" db:"duration_in_seconds"`
	CreatedAt         time.Time         `json:"created_at" db:"created_at,omitempty"`
	UpdatedAt         time.Time         `json:"updated_at" db:"updated_at,omitempty"`
	OrderNumber       int               `json:"order" db:"order_no"`
	QuestionMedia     string            `json:"question_media" db:"question_media"`
	OptionsMedia      string            `json:"options_media" db:"options_media"`
	Resource          sql.NullString    `json:"resource" db:"resource"`
}

type QuestionForUser struct {
	ID                uuid.UUID         `json:"id" db:"id"`
	Question          string            `json:"question" db:"question"`
	Type              int               `json:"type" db:"type"`
	RawOptions        []byte            `json:"omitempty" db:"options"`
	Options           map[string]string `json:"options" db:"omitempty"`
	DurationInSeconds int               `json:"duration" db:"duration_in_seconds"`
	OrderNumber       int               `json:"order" db:"order_no"`
	Points            int               `json:"points" db:"points"`
	QuestionMedia     string            `json:"question_media" db:"question_media"`
	OptionsMedia      string            `json:"options_media" db:"options_media"`
	Resource          sql.NullString    `json:"resource" db:"resource"`
}

// QuizModel implements quiz related database operations
type QuestionModel struct {
	db     *goqu.Database
	logger *zap.Logger
}

// InitQuizModel initializes the QuizModel
func InitQuestionModel(goquDB *goqu.Database, logger *zap.Logger) *QuestionModel {
	return &QuestionModel{db: goquDB, logger: logger}
}

func (model *QuestionModel) RegisterQuizAndQuestions(userId string, title string, description string, questions []Question) (quizIdResult uuid.UUID, err error) {

	isOk := false
	transaction, err := model.db.Begin()

	if err != nil {
		return uuid.UUID{}, err
	}

	// The commit error becomes the returned error: reporting success for a quiz
	// that was rolled back hands the caller ids that do not exist.
	defer func() {
		if isOk {
			if commitErr := transaction.Commit(); commitErr != nil {
				model.logger.Error("error during commit in register question", zap.Error(commitErr))
				err = commitErr
			}
		} else {
			if rollbackErr := transaction.Rollback(); rollbackErr != nil {
				model.logger.Error("error during rollback in register question", zap.Error(rollbackErr))
			}
		}
	}()

	quizId, err := registerQuiz(transaction, title, description, userId)

	if err != nil {
		model.logger.Debug("error in registerQuiz", zap.Error(err))
		return quizId, err
	}

	ids, err := registerQuestions(transaction, questions)

	if err != nil {
		return quizId, err
	}

	err = registerQuestionToQuizzes(transaction, quizId, ids)

	if err != nil {
		return quizId, err
	}

	isOk = true
	return quizId, nil
}

func (model *QuestionModel) AppendQuestionsToQuiz(transaction *goqu.TxDatabase, quizId string, questions []Question) ([]uuid.UUID, error) {
	if len(questions) == 0 {
		return []uuid.UUID{}, nil
	}

	ids, err := registerQuestions(transaction, questions)
	if err != nil {
		return ids, err
	}

	if len(ids) == 0 {
		return ids, errors.New(constants.ErrAIAppendFailed)
	}

	// Lock the quiz row so two appends to the same quiz cannot both read the same
	// tail and overwrite each other's link, orphaning one batch.
	var lockedQuizId sql.NullString
	_, err = transaction.From(constants.QuizzesTable).
		Select("id").
		Where(goqu.Ex{"id": quizId}).
		ForUpdate(exp.Wait).
		ScanVal(&lockedQuizId)
	if err != nil {
		return ids, err
	}

	var previousLastQuestion sql.NullString
	_, err = transaction.From(constants.QuizQuestionsTable).
		Select("question_id").
		Where(goqu.Ex{"quiz_id": quizId, "next_question": nil}).
		Order(goqu.C("question_id").Asc()).
		Limit(1).
		ScanVal(&previousLastQuestion)
	if err != nil && err != sql.ErrNoRows {
		return ids, err
	}

	if previousLastQuestion.Valid {
		_, err = transaction.Update(constants.QuizQuestionsTable).
			Set(goqu.Record{"next_question": ids[0]}).
			Where(goqu.Ex{"quiz_id": quizId, "question_id": previousLastQuestion.String}).
			Executor().Exec()
		if err != nil {
			return ids, err
		}
	}

	parsedQuizId, err := uuid.Parse(quizId)
	if err != nil {
		return ids, err
	}

	err = registerQuestionToQuizzes(transaction, parsedQuizId, ids)
	if err != nil {
		return ids, err
	}

	return ids, nil
}

func registerQuiz(transaction *goqu.TxDatabase, title, description, userId string) (uuid.UUID, error) {
	quizId, err := uuid.NewUUID()

	if err != nil {
		return quizId, err
	}

	ok, err := transaction.Insert(QuizzesTable).Rows(
		goqu.Record{
			"id":          quizId,
			"title":       title,
			"description": sql.NullString{Valid: description != "", String: description},
			"creator_id":  userId,
		},
	).Returning("id").Executor().ScanVal(&quizId)

	if err != nil {
		return quizId, err
	}

	if !ok {
		return quizId, sql.ErrNoRows
	}
	return quizId, nil
}

func registerQuestions(transaction *goqu.TxDatabase, questions []Question) ([]uuid.UUID, error) {
	ids := []uuid.UUID{}
	records := []goqu.Record{}

	if len(questions) == 0 {
		return ids, nil
	}

	for _, question := range questions {
		if question.ID == uuid.Nil {
			questionId, err := uuid.NewUUID()
			if err != nil {
				return ids, err
			}
			question.ID = questionId
		}

		options, err := json.Marshal(question.Options)
		if err != nil {
			return ids, err
		}

		answers, err := json.Marshal(question.Answers)
		if err != nil {
			return ids, err
		}

		records = append(records, goqu.Record{
			"id":                  question.ID,
			"question":            question.Question,
			"type":                question.Type,
			"options":             string(options),
			"answers":             string(answers),
			"points":              question.Points,
			"duration_in_seconds": question.DurationInSeconds,
			"question_media":      question.QuestionMedia,
			"options_media":       question.OptionsMedia,
			"resource":            question.Resource.String,
		})
	}

	err := transaction.Insert(QuestionTable).Rows(
		records,
	).Returning("id").Executor().ScanVals(&ids)

	if err != nil {
		return ids, err
	}

	return ids, err
}

func registerQuestionToQuizzes(transaction *goqu.TxDatabase, quizId uuid.UUID, questionIds []uuid.UUID) error {
	records := []goqu.Record{}
	if len(questionIds) == 0 {
		return nil
	}

	for questionIdIndex, questionId := range questionIds {

		id, err := uuid.NewUUID()

		if err != nil {
			return err
		}

		nextQuestion := uuid.NullUUID{}
		if questionIdIndex+1 != len(questionIds) {
			nextQuestion.Valid = true
			nextQuestion.UUID = questionIds[questionIdIndex+1]
		}

		records = append(records,
			goqu.Record{
				"id":            id,
				"question_id":   questionId,
				"quiz_id":       quizId,
				"next_question": nextQuestion,
			},
		)
	}

	rows, err := transaction.Insert("quiz_questions").Rows(
		records,
	).Executor().Exec()

	if err != nil {
		return err
	}

	insertedRowCount, err := rows.RowsAffected()

	if err != nil {
		return err
	}

	if insertedRowCount == 0 {
		return sql.ErrNoRows
	}

	return nil
}

func (model *QuestionModel) GetQuestionById(QuestionId string) (structs.QuestionAnalytics, error) {
	var questionAnalytics structs.QuestionAnalytics

	_, err := model.db.
		From(QuestionTable).
		Select(
			goqu.I(constants.QuestionsTable+".id").As("question_id"),
			goqu.I(constants.QuestionsTable+".answers").As("correct_answer"),
			"question",
			"options",
			"question_media",
			"options_media",
			"resource",
			"points",
			"type",
			"duration_in_seconds",
		).
		Where(goqu.Ex{
			constants.QuestionsTable + ".id": QuestionId,
		}).
		ScanStruct(&questionAnalytics)

	if err != nil {
		return questionAnalytics, err
	}

	err = json.Unmarshal(questionAnalytics.RawOptions, &questionAnalytics.Options)
	if err != nil {
		return questionAnalytics, err
	}

	questionAnalytics.QuestionType, err = quizUtilsHelper.GetQuestionType(questionAnalytics.QuestionTypeID)
	if err != nil {
		return questionAnalytics, err
	}

	return questionAnalytics, nil
}

func (model *QuestionModel) ListQuestionsWithAnswerByQuizId(QuizId string, media string) ([]structs.QuestionAnalytics, int64, error) {

	var questionAnalytics []structs.QuestionAnalytics
	var quizPlayedCount int64
	found, err := model.db.From(ActiveQuizzesTable).Select(goqu.COUNT(goqu.I("*")).As("count")).Where(goqu.Ex{"quiz_id": QuizId, "activated_to": goqu.Op{"isNot": nil}}).ScanVal(&quizPlayedCount)

	if err != nil {
		return questionAnalytics, quizPlayedCount, err
	}

	if !found {
		return questionAnalytics, quizPlayedCount, sql.ErrNoRows
	}

	// Walk the next_question chain so the listing reflects admin-defined order.
	// chain.pos is the primary sort; created_at is a fallback for legacy quizzes whose
	// next_question column was never populated (all rows would land at pos=1 there).
	rawSQL := `
		WITH RECURSIVE chain AS (
			SELECT qq.question_id, qq.next_question, qq.created_at, 1 AS pos
			FROM quiz_questions qq
			WHERE qq.quiz_id = $1
				AND NOT EXISTS (
					SELECT 1 FROM quiz_questions qq2
					WHERE qq2.quiz_id = $1 AND qq2.next_question = qq.question_id
				)
			UNION ALL
			SELECT qq.question_id, qq.next_question, qq.created_at, chain.pos + 1
			FROM quiz_questions qq
			JOIN chain ON qq.question_id = chain.next_question
			WHERE qq.quiz_id = $1 AND chain.pos < 10000
		)
		SELECT q.id AS question_id,
			   q.answers AS correct_answer,
			   q.question,
			   q.options,
			   q.question_media,
			   q.options_media,
			   q.resource,
			   q.points,
			   q.type,
			   q.duration_in_seconds
		FROM chain
		JOIN questions q ON q.id = chain.question_id`

	args := []interface{}{QuizId}
	if media != "" {
		rawSQL += ` WHERE (q.question_media = $2 OR q.options_media = $2)`
		args = append(args, media)
	}
	rawSQL += ` ORDER BY chain.pos, chain.created_at`

	err = model.db.ScanStructs(&questionAnalytics, rawSQL, args...)
	if err != nil {
		return nil, quizPlayedCount, err
	}
	for index := 0; index < len(questionAnalytics); index++ {
		json.Unmarshal(questionAnalytics[index].RawOptions, &questionAnalytics[index].Options)

		questionAnalytics[index].QuestionType, err = quizUtilsHelper.GetQuestionType(questionAnalytics[index].QuestionTypeID)
		if err != nil {
			return nil, quizPlayedCount, err
		}
	}

	return questionAnalytics, quizPlayedCount, nil
}

// ListQuestionTextsByQuizId returns just the question text of every question in a
// quiz, in no particular order. Unlike ListQuestionsWithAnswerByQuizId it does not
// require the quiz to have been hosted, so it also works on a brand new quiz.
func (model *QuestionModel) ListQuestionTextsByQuizId(quizId string) ([]string, error) {
	questionIds := model.db.From(constants.QuizQuestionsTable).
		Select("question_id").
		Where(goqu.Ex{"quiz_id": quizId})

	var questions []string
	err := model.db.From(QuestionTable).
		Select("question").
		Where(goqu.Ex{"id": goqu.Op{"in": questionIds}}).
		Executor().ScanVals(&questions)

	return questions, err
}

func (model *QuestionModel) GetAnswersPointsDurationType(QuestionID string) ([]int, int16, int, int, error) {

	var answers []int = []int{}
	var answerDurationInSeconds int
	var answerBytes []byte = []byte{}
	var answerPoints int16
	var questionType int

	rows, err := model.db.Select(goqu.I("answers"), goqu.I("points"), goqu.I("duration_in_seconds"), goqu.I("type")).From(QuestionTable).Where(goqu.I("id").Eq(QuestionID)).Executor().Query()

	if err != nil {
		return answers, answerPoints, answerDurationInSeconds, 0, err
	}
	defer rows.Close()

	if rows.Next() {
		err = rows.Scan(&answerBytes, &answerPoints, &answerDurationInSeconds, &questionType)
		if err != nil {
			return answers, answerPoints, answerDurationInSeconds, 0, err
		}
	}

	err = json.Unmarshal(answerBytes, &answers)
	if err != nil {
		return answers, answerPoints, answerDurationInSeconds, 0, err
	}

	return answers, answerPoints, answerDurationInSeconds, questionType, nil
}

func (model *QuestionModel) GetCurrentQuestion(id uuid.UUID) (QuestionForUser, error) {
	var question QuestionForUser

	ok, err := model.db.From(constants.QuestionsTable).
		Select(
			goqu.I(constants.QuestionsTable+".id"),
			"order_no",
			"duration_in_seconds",
			"question",
			"type",
			"options",
			"points",
			"question_media",
			"options_media",
			"resource",
		).InnerJoin(
		goqu.T(constants.ActiveQuizQuestionsTable), goqu.On(goqu.I(constants.QuestionsTable+".id").Eq(goqu.I(constants.ActiveQuizQuestionsTable+".question_id")))).
		Where(goqu.Ex{
			constants.QuestionsTable + ".id": id.String(),
		}).Limit(1).ScanStruct(&question)

	if !ok && err == nil {
		return question, sql.ErrNoRows
	} else if !ok || err != nil {
		return question, err
	} else {
		err = json.Unmarshal(question.RawOptions, &question.Options)
		if err != nil {
			return QuestionForUser{}, err
		}
		return question, nil
	}
}

func (model *QuestionModel) GetTotalQuestionCount(activeQuizId string) (int64, error) {
	return model.db.From(ActiveQuizQuestionsTable).Where(goqu.Ex{
		"active_quiz_id": activeQuizId,
	}).Count()
}

func (model *QuestionModel) CreateQuestion(transaction *goqu.TxDatabase, question Question) (uuid.UUID, error) {
	options, err := json.Marshal(question.Options)
	if err != nil {
		return uuid.UUID{}, err
	}

	answers, err := json.Marshal(question.Answers)
	if err != nil {
		return uuid.UUID{}, err
	}

	questionId, err := uuid.NewUUID()
	if err != nil {
		return uuid.UUID{}, err
	}

	_, err = transaction.Insert(QuestionTable).Rows(
		goqu.Record{
			"id":                  questionId,
			"question":            question.Question,
			"type":                question.Type,
			"options":             string(options),
			"answers":             string(answers),
			"points":              question.Points,
			"duration_in_seconds": question.DurationInSeconds,
			"question_media":      question.QuestionMedia,
			"options_media":       question.OptionsMedia,
			"resource":            question.Resource.String,
			"created_at":          goqu.L("now()"),
			"updated_at":          goqu.L("now()"),
		},
	).Executor().Exec()
	if err != nil {
		return uuid.UUID{}, err
	}

	return questionId, nil
}

func (model *QuestionModel) SyncQuizQuestionSettings(transaction *goqu.TxDatabase, quizId string, points int16, durationInSeconds int) error {
	questionIds := transaction.From(constants.QuizQuestionsTable).
		Select("question_id").
		Where(goqu.Ex{"quiz_id": quizId})

	_, err := transaction.Update(QuestionTable).
		Set(goqu.Record{
			"points":              points,
			"duration_in_seconds": durationInSeconds,
			"updated_at":          goqu.L("now()"),
		}).
		Where(goqu.Ex{"id": goqu.Op{"in": questionIds}}).
		Executor().Exec()

	return err
}

// ValidateQuestionSet confirms the incoming ids match the quiz's question set exactly.
// Guards against stale clients reordering against a quiz that has had questions added/removed.
func (model *QuestionModel) ValidateQuestionSet(transaction *goqu.TxDatabase, quizId string, ids []string) error {
	var dbIds []string
	err := transaction.From(constants.QuizQuestionsTable).
		Select("question_id").
		Where(goqu.Ex{"quiz_id": quizId}).
		Executor().ScanVals(&dbIds)
	if err != nil {
		return err
	}

	if len(dbIds) != len(ids) {
		return fmt.Errorf("question set mismatch: quiz has %d questions but %d were provided", len(dbIds), len(ids))
	}

	dbSet := make(map[string]struct{}, len(dbIds))
	for _, id := range dbIds {
		dbSet[id] = struct{}{}
	}
	seen := make(map[string]struct{}, len(ids))
	for _, id := range ids {
		if _, dup := seen[id]; dup {
			return fmt.Errorf("question set mismatch: duplicate id %s", id)
		}
		seen[id] = struct{}{}
		if _, ok := dbSet[id]; !ok {
			return fmt.Errorf("question set mismatch: id %s does not belong to quiz", id)
		}
	}

	return nil
}

// ReorderQuestions rewrites the next_question chain for a quiz to match the given order.
// Caller must validate set equality first (see ValidateQuestionSet).
func (model *QuestionModel) ReorderQuestions(transaction *goqu.TxDatabase, quizId string, ids []string) error {
	_, err := transaction.Update(constants.QuizQuestionsTable).
		Set(goqu.Record{"next_question": nil}).
		Where(goqu.Ex{"quiz_id": quizId}).
		Executor().Exec()
	if err != nil {
		return err
	}

	for i := 0; i < len(ids)-1; i++ {
		_, err := transaction.Update(constants.QuizQuestionsTable).
			Set(goqu.Record{"next_question": ids[i+1]}).
			Where(goqu.Ex{"quiz_id": quizId, "question_id": ids[i]}).
			Executor().Exec()
		if err != nil {
			return err
		}
	}

	return nil
}

// Rewire quiz_questions to point at the new question id and fix the previous link.
func (model *QuestionModel) RewireQuizQuestionForEdit(transaction *goqu.TxDatabase, quizId, oldQuestionId string, newQuestionId uuid.UUID) error {
	result, err := transaction.Update(constants.QuizQuestionsTable).
		Set(goqu.Record{"question_id": newQuestionId}).
		Where(goqu.Ex{"quiz_id": quizId, "question_id": oldQuestionId}).
		Executor().Exec()
	if err != nil {
		return err
	}

	affectedRow, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affectedRow == 0 {
		return sql.ErrNoRows
	}

	_, err = transaction.Update(constants.QuizQuestionsTable).
		Set(goqu.Record{"next_question": newQuestionId}).
		Where(goqu.Ex{"quiz_id": quizId, "next_question": oldQuestionId}).
		Executor().Exec()
	if err != nil {
		return err
	}

	return nil
}

// Update previous question's next_question pointer (column) by using `next_question` and `previos_question` id
func (model *QuestionModel) UpdatePreviousQuestionById(transaction *goqu.TxDatabase, questionId string) error {

	var nextQuestionId, previousQuestionId sql.NullString

	// Get the `next_question` of the question to be deleted
	_, err := model.db.From("quiz_questions").
		Select("next_question").
		Where(goqu.Ex{"question_id": questionId}).
		ScanVal(&nextQuestionId)
	if err != nil {
		return err
	}

	// Get the `previos_question` of the question to be deleted
	_, err = model.db.From("quiz_questions").
		Select("question_id").
		Where(goqu.Ex{"next_question": questionId}).
		ScanVal(&previousQuestionId)
	if err != nil && err != sql.ErrNoRows {
		return err
	}

	if previousQuestionId.Valid && nextQuestionId.Valid {
		// Deleted question is in the middle, update the previous question's next_question
		_, err = transaction.Update("quiz_questions").
			Where(goqu.Ex{"question_id": previousQuestionId.String}).
			Set(goqu.Record{"next_question": nextQuestionId.String}).
			Executor().Exec()
		if err != nil {
			return err
		}
	} else if previousQuestionId.Valid && !nextQuestionId.Valid {
		// Deleted question is the last one, update the previous question's next_question to NULL
		_, err = transaction.Update("quiz_questions").
			Where(goqu.Ex{"question_id": previousQuestionId.String}).
			Set(goqu.Record{"next_question": nil}).
			Executor().Exec()
		if err != nil {
			return err
		}
	}

	return nil
}

// Delete question's reference from `quiz_questions` table and from `questions` table also
func (model *QuestionModel) DeleteQuestionById(transaction *goqu.TxDatabase, questionId string) error {

	_, err := transaction.Delete(constants.QuizQuestionsTable).Where(goqu.Ex{"question_id": questionId}).Executor().Exec()
	if err != nil {
		return err
	}

	err = deleteQuestionsByIds(transaction, []string{questionId})
	if err != nil {
		return err
	}

	return nil
}

// Delete questions by id (delete multiple question at a time)
func deleteQuestionsByIds(transaction *goqu.TxDatabase, questionIds []string) error {

	// why ? if questionIds len is 0 then sql query return syntax error so here handle this error
	if len(questionIds) <= 0 {
		return nil
	}

	_, err := transaction.Delete(QuestionTable).Where(goqu.Ex{"id": questionIds}).Executor().Exec()
	if err != nil {
		return err
	}

	return nil
}
