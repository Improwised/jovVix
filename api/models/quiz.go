package models

import (
	"database/sql"
	"encoding/json"
	"net/url"
	"strings"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	"github.com/doug-martin/goqu/v9/exp"
	"github.com/google/uuid"
)

const QuizzesTable = "quizzes"

// ReportVisibleTo matches the sessions whose report userId may read, for a query that names
// active_quizzes "aq" and quizzes "q": sessions they hosted, and sessions of a quiz they created
// that someone they shared it with hosted (GitHub #38). Anyone can host a public quiz, so
// creating the quiz is not enough on its own. Revoking the share hides those sessions again.
func ReportVisibleTo(userId string) exp.Expression {
	hostHasShare := goqu.From(goqu.T(SharedQuizzesTable).As("sq")).
		InnerJoin(goqu.T(UserTable).As("su"), goqu.On(goqu.Ex{"su.email": goqu.I("sq.shared_to")})).
		Where(goqu.Ex{"sq.quiz_id": goqu.I("aq.quiz_id"), "su.id": goqu.I("aq.admin_id")}).
		Select(goqu.L("1"))
	return goqu.Or(
		goqu.I("aq.admin_id").Eq(userId),
		goqu.And(goqu.I("q.creator_id").Eq(userId), goqu.L("EXISTS ?", hostHasShare)),
	)
}

// QuizModel implements quiz related database operations
type QuizModel struct {
	db *goqu.Database
}

// InitQuizModel initializes the QuizModel
func InitQuizModel(goquDB *goqu.Database) *QuizModel {
	return &QuizModel{db: goquDB}
}

type QuizAnalysis struct {
	ID                uuid.UUID              `json:"question_id" db:"question_id"`
	Question          string                 `json:"question" db:"question"`
	Type              int                    `json:"type" db:"type"`
	Options           map[string]string      `json:"options" db:"options"`
	QuestionsMedia    string                 `db:"question_media" json:"question_media"`
	OptionsMedia      string                 `db:"options_media" json:"options_media"`
	Resource          string                 `db:"resource" json:"resource"`
	CorrectAnswers    []int                  `json:"correct_answer" db:"answers"`
	SelectedAnswers   map[string]interface{} `json:"selected_answers" db:"selected_answers"`
	DurationInSeconds int                    `json:"duration" db:"duration_in_seconds"`
	AvgResponseTime   float32                `json:"avg_response_time" db:"avg_response_time"`
	RoomCode          *int                   `json:"room_code" db:"room_code"`
}

type QuizzesAnalysis struct {
	ID             uuid.UUID      `json:"id" db:"id"`
	QuizID         uuid.UUID      `json:"quiz_id" db:"quiz_id"`
	Sessions       int            `json:"sessions" db:"sessions"`
	Title          string         `json:"title" db:"title"`
	Description    sql.NullString `json:"description,omitempty" db:"description"`
	ActivatedTo    sql.NullTime   `json:"activated_to,omitempty" db:"activated_to"`
	ActivatedFrom  sql.NullTime   `json:"activated_from,omitempty" db:"activated_from"`
	Questions      int            `json:"questions" db:"questions"`
	Participants   int            `json:"participants" db:"participants"`
	CorrectAnswers int            `json:"correct_answers" db:"correct_answers"`
	// Accuracy is the share of right answers in percent. Surveys have no right answer and are left
	// out; without a graded question there is none.
	Accuracy *float64 `json:"accuracy" db:"accuracy"`
	Winner   *string  `json:"winner" db:"-"`
}

// ReportBar is one report as the chart above the list draws it.
type ReportBar struct {
	ID           uuid.UUID  `json:"id" db:"id"`
	Title        string     `json:"title" db:"title"`
	Started      *time.Time `json:"started" db:"activated_from"`
	Participants int        `json:"participants" db:"participants"`
	Accuracy     *float64   `json:"accuracy" db:"accuracy"`
}

// ReportFilter narrows the reports list: a part of the title, and sessions started from Date up to To.
type ReportFilter struct {
	Name, Date, To string
}

type QuizWithQuestions struct {
	ID             uuid.UUID      `json:"id" db:"id"`
	Title          string         `json:"title" db:"title" validate:"required"`
	Description    sql.NullString `json:"description,omitempty" db:"description"`
	CreatorID      *string        `json:"creator_id,omitempty" db:"creator_id"`
	IsPublic       bool           `json:"is_public" db:"is_public"`
	CategoryId     sql.NullString `json:"category_id,omitempty" db:"category_id"`
	CategoryName   sql.NullString `json:"category_name,omitempty" db:"category_name"`
	CoverImage     sql.NullString `json:"-" db:"cover_image"`
	HasCoverImage  bool           `json:"has_cover_image" db:"has_cover_image"`
	CreatedAt      time.Time      `json:"created_at,omitempty" db:"created_at,omitempty"`
	UpdatedAt      time.Time      `json:"updated_at,omitempty" db:"updated_at,omitempty"`
	TotalQuestions int            `json:"total_questions" db:"total_questions"`
}

var hasCoverImageExpr = goqu.L("(quizzes.cover_image IS NOT NULL)")

// DecodeQuizTitle decodes legacy URL-path-encoded quiz titles (for example
// "Maps%20and%20Rivers" from older CSV uploads) while preserving "+" and
// returning raw titles containing literal "%" unchanged instead of failing.
func DecodeQuizTitle(title string) string {
	decoded, err := url.PathUnescape(title)
	if err != nil {
		return title
	}
	return decoded
}

// GetQuizzesByAdmin returns the quizzes an admin can manage. When includePublic
// is true (public-quiz admins), it also includes every public quiz regardless of
// creator, so they can manage quizzes made by other admins or orphaned ones.
func (model *QuizModel) GetQuizzesByAdmin(creator_id string, includePublic bool) ([]QuizWithQuestions, error) {

	questionsCountSubquery := model.db.From("quiz_questions").
		Select(goqu.COUNT("question_id")).
		Where(goqu.C("quiz_id").Eq(goqu.I("quizzes.id")))

	var whereClause goqu.Expression = goqu.I("creator_id").Eq(creator_id)
	if includePublic {
		whereClause = goqu.Or(goqu.I("creator_id").Eq(creator_id), goqu.I("is_public").Eq(true))
	}

	rows, err := model.db.From("quizzes").
		Select(
			goqu.I("quizzes.id"),
			goqu.I("quizzes.title"),
			goqu.I("quizzes.description"),
			goqu.I("quizzes.creator_id"),
			goqu.I("quizzes.is_public"),
			hasCoverImageExpr.As("has_cover_image"),
			goqu.I("quizzes.created_at"),
			goqu.I("quizzes.updated_at"),
			questionsCountSubquery.As("total_questions"),
		).
		Order(goqu.I("created_at").Desc()).
		Where(whereClause).
		Executor().Query()

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	var quizzes []QuizWithQuestions = []QuizWithQuestions{}

	for rows.Next() {
		var quizWithQuestions QuizWithQuestions

		err := rows.Scan(&quizWithQuestions.ID, &quizWithQuestions.Title, &quizWithQuestions.Description, &quizWithQuestions.CreatorID, &quizWithQuestions.IsPublic, &quizWithQuestions.HasCoverImage, &quizWithQuestions.CreatedAt, &quizWithQuestions.UpdatedAt, &quizWithQuestions.TotalQuestions)

		if err != nil {
			return quizzes, err
		}

		quizWithQuestions.Title = DecodeQuizTitle(quizWithQuestions.Title)
		quizzes = append(quizzes, quizWithQuestions)
	}
	return quizzes, nil
}

func (model *QuizModel) CreateQuiz(title, description, userId string, isPublic bool, categoryId, coverImage string) (uuid.UUID, error) {
	quizId, err := uuid.NewUUID()
	if err != nil {
		return quizId, err
	}

	record := goqu.Record{
		"id":          quizId,
		"title":       title,
		"description": sql.NullString{Valid: description != "", String: description},
		"creator_id":  userId,
		"is_public":   isPublic,
	}
	if categoryId != "" {
		record["category_id"] = categoryId
	}
	if coverImage != "" {
		record["cover_image"] = coverImage
	}

	ok, err := model.db.Insert(QuizzesTable).Rows(record).Returning("id").Executor().ScanVal(&quizId)
	if err != nil {
		return quizId, err
	}
	if !ok {
		return quizId, sql.ErrNoRows
	}

	return quizId, nil
}

// UpdateQuizPublicMeta updates the category and cover image of a quiz. A nil
// pointer leaves the column untouched; a pointer to an empty string clears it.
// It is a no-op when both are nil.
func (model *QuizModel) UpdateQuizPublicMeta(transaction *goqu.TxDatabase, quizId string, categoryId, coverImage *string) error {
	record := goqu.Record{}

	if categoryId != nil {
		record["category_id"] = sql.NullString{Valid: *categoryId != "", String: *categoryId}
	}
	if coverImage != nil {
		record["cover_image"] = sql.NullString{Valid: *coverImage != "", String: *coverImage}
	}

	if len(record) == 0 {
		return nil
	}

	// quizzes has no updated_at trigger — the DDL default only fires on insert.
	record["updated_at"] = time.Now()

	_, err := transaction.Update(QuizzesTable).Set(record).Where(goqu.Ex{"id": quizId}).Executor().Exec()
	return err
}

// GetPublicQuizzes returns quizzes whose creator has marked them public,
// with question counts and categories. Trending mode ranks recent player activity.
func (model *QuizModel) GetPublicQuizzes(trending bool) ([]QuizWithQuestions, error) {
	questionsCountSubquery := model.db.From("quiz_questions").
		Select(goqu.COUNT("question_id")).
		Where(goqu.C("quiz_id").Eq(goqu.I("quizzes.id")))

	query := model.db.From("quizzes").
		Select(
			goqu.I("quizzes.id"),
			goqu.I("quizzes.title"),
			goqu.I("quizzes.description"),
			goqu.I("quizzes.creator_id"),
			goqu.I("quizzes.is_public"),
			goqu.I("quiz_categories.name").As("category_name"),
			hasCoverImageExpr.As("has_cover_image"),
			goqu.I("quizzes.created_at"),
			goqu.I("quizzes.updated_at"),
			questionsCountSubquery.As("total_questions"),
		).
		LeftJoin(goqu.T(QuizCategoriesTable), goqu.On(goqu.Ex{"quiz_categories.id": goqu.I("quizzes.category_id")})).
		Where(goqu.I("quizzes.is_public").Eq(true)).
		Order(goqu.I("quizzes.created_at").Desc())

	if trending {
		// Count plays from the session rows, not the answer rows: one row per
		// player instead of one per answered question keeps this cheap on the
		// landing page, which every visitor hits.
		recentPlays := model.db.From(goqu.T(UserPlayedQuizTable).As("player")).
			Join(goqu.T(ActiveQuizzesTable).As("session"), goqu.On(goqu.I("session.id").Eq(goqu.I("player.active_quiz_id")))).
			Select(goqu.I("session.quiz_id"), goqu.L("COUNT(?)", goqu.I("player.id")).As("play_count")).
			Where(
				goqu.I("player.is_host").IsFalse(),
				goqu.I("player.created_at").Gte(goqu.L("CURRENT_TIMESTAMP - INTERVAL '30 days'")),
			).
			GroupBy(goqu.I("session.quiz_id"))

		// LEFT JOIN so quizzes without plays in the window still fill the row.
		query = query.LeftJoin(recentPlays.As("plays"), goqu.On(goqu.I("plays.quiz_id").Eq(goqu.I("quizzes.id")))).
			Order(goqu.I("plays.play_count").Desc().NullsLast(), goqu.I("quizzes.created_at").Desc(), goqu.I("quizzes.id").Asc()).
			Limit(6)
	}

	rows, err := query.Executor().Query()

	if err != nil {
		return nil, err
	}
	defer rows.Close()

	quizzes := []QuizWithQuestions{}
	for rows.Next() {
		var q QuizWithQuestions
		if err := rows.Scan(&q.ID, &q.Title, &q.Description, &q.CreatorID, &q.IsPublic, &q.CategoryName, &q.HasCoverImage, &q.CreatedAt, &q.UpdatedAt, &q.TotalQuestions); err != nil {
			return quizzes, err
		}
		q.Title = DecodeQuizTitle(q.Title)
		quizzes = append(quizzes, q)
	}
	return quizzes, rows.Err()
}

type QuizCoverMeta struct {
	IsPublic  bool      `db:"is_public"`
	HasCover  bool      `db:"has_cover"`
	UpdatedAt time.Time `db:"updated_at"`
}

func (model *QuizModel) GetQuizCoverMeta(quizId string) (QuizCoverMeta, error) {
	var meta QuizCoverMeta

	found, err := model.db.From(QuizzesTable).
		Select(
			goqu.I("is_public"),
			goqu.L("(cover_image IS NOT NULL)").As("has_cover"),
			goqu.I("updated_at"),
		).
		Where(goqu.Ex{"id": quizId}).
		Limit(1).
		ScanStruct(&meta)
	if err != nil {
		return meta, err
	}
	if !found {
		return meta, sql.ErrNoRows
	}

	return meta, nil
}

func (model *QuizModel) GetQuizCoverImage(quizId string) (string, error) {
	var coverImage sql.NullString

	found, err := model.db.From(QuizzesTable).
		Select("cover_image").
		Where(goqu.Ex{"id": quizId}).
		Limit(1).
		ScanVal(&coverImage)
	if err != nil {
		return "", err
	}
	if !found || !coverImage.Valid {
		return "", sql.ErrNoRows
	}

	return coverImage.String, nil
}

func (model *QuizModel) GetQuizById(quizId string) (QuizWithQuestions, error) {
	var quiz QuizWithQuestions
	found, err := model.db.From(QuizzesTable).
		Select(
			"id",
			"title",
			"description",
			"creator_id",
			"is_public",
			"category_id",
			"cover_image",
			"created_at",
			"updated_at",
		).
		Where(goqu.Ex{"id": quizId}).
		Limit(1).
		ScanStruct(&quiz)
	if err != nil {
		return quiz, err
	}
	if !found {
		return quiz, sql.ErrNoRows
	}

	quiz.Title = DecodeQuizTitle(quiz.Title)

	return quiz, nil
}

func (model *QuizModel) GetSharedQuestions(invitationCode int) ([]Question, sql.NullTime, error) {

	var QuestionDeliveryTime sql.NullTime = sql.NullTime{}
	statement, err := model.db.Prepare(`
	with core as (
		select
			q.*,
			aq.quiz_id,
			aq.current_question,
			aq.is_question_active,
			aq.question_delivery_time,
			aqq.order_no
		from
			active_quiz_questions aqq
		join active_quizzes aq on
			aq.invitation_code = $1
			and aq.id = aqq.active_quiz_id
		join questions q on
			q.id = aqq.question_id
			),
			max_order as (
		select
			order_no
		from
			(
			select
			(case
				when is_question_active is null then 0
				when is_question_active then order_no
				else order_no + 1
				end)
			as order_no
			from
				core
			where
				id = current_question
			union
				select
					0
		) x
		order by
			order_no desc
		limit 1
		)select
			id,
			quiz_id,
			order_no,
			question_delivery_time,
			question,
			options,
			answers,
			points,
			duration_in_seconds,
			question_media,
			options_media,
			resource,
			created_at,
			updated_at
		from
			core
		where
			order_no >= (
			select
				order_no
			from
				max_order
		)
		order by
			order_no;
	`)

	if err != nil {
		return nil, QuestionDeliveryTime, err
	}

	rows, err := statement.Query(invitationCode)
	var questions []Question = []Question{}

	if err != nil {
		if err == sql.ErrNoRows {
			return questions, QuestionDeliveryTime, nil
		}

		return nil, QuestionDeliveryTime, err
	}

	for rows.Next() {
		question := Question{}
		var options []byte
		var answers []byte
		err := rows.Scan(&question.ID, &question.QuizId, &question.OrderNumber, &QuestionDeliveryTime, &question.Question, &options, &answers, &question.Points, &question.DurationInSeconds, &question.QuestionMedia, &question.OptionsMedia, &question.Resource, &question.CreatedAt, &question.UpdatedAt)
		if err != nil {

			return nil, QuestionDeliveryTime, err
		}

		err = json.Unmarshal(options, &question.Options)

		if err != nil {
			return questions, QuestionDeliveryTime, err
		}

		err = json.Unmarshal(answers, &question.Answers)

		if err != nil {
			return questions, QuestionDeliveryTime, err
		}

		questions = append(questions, question)
	}

	return questions, QuestionDeliveryTime, nil
}

func (model *QuizModel) UpdateCurrentQuestion(sessionId, questionID uuid.UUID, isActive bool) error {
	records := goqu.Record{
		"current_question":   questionID,
		"is_question_active": isActive,
		"updated_at":         goqu.L("now()"),
	}

	if isActive {
		records["question_delivery_time"] = goqu.L("now()")
	} else {
		records["question_delivery_time"] = nil
	}

	result, err := model.db.Update("active_quizzes").Set(records).Where(goqu.I("id").Eq(sessionId)).Executor().Exec()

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

	return nil
}

func (model *QuizModel) IsAllAnswerGathered(sessionId uuid.UUID, questionId uuid.UUID) (bool, error) {

	var skippable bool
	found, err := model.db.
		From(goqu.T(UserPlayedQuizTable).As("upq")).
		InnerJoin(goqu.T(UserQuizResponsesTable).As("upr"),
			goqu.
				On(goqu.Ex{
					"user_played_quiz_id": goqu.I("upq.id"),
					"active_quiz_id":      sessionId,
					"question_id":         questionId,
				})).
		Where(goqu.I("upq.is_host").Eq(false)).
		Select(
			goqu.COUNT("upr.id").Eq(goqu.SUM(goqu.Case().
				When(goqu.I("upr.is_attend").Eq(true), 1).
				Else(0))).
				As("is_skippable")).ScanVal(&skippable)

	if err != nil {
		return false, err
	}

	if !found {
		return false, sql.ErrNoRows
	}

	return skippable, nil
}

func (model *QuizModel) GetQuizAnalysis(activeQuizId string) ([]QuizAnalysis, error) {
	var quizAnalysis []QuizAnalysis

	// Define the main query
	quizResponseAnalysis := model.db.From(goqu.T(UserQuizResponsesTable).As("uqr")).
		InnerJoin(goqu.T(UserPlayedQuizTable).As("upq"), goqu.On(goqu.Ex{"uqr.user_played_quiz_id": goqu.I("upq.id")})).
		InnerJoin(goqu.T(UserTable).As("u"), goqu.On(goqu.Ex{"upq.user_id": goqu.I("u.id")})).
		Select(
			goqu.C("question_id"),
			goqu.L("jsonb_object_agg(?, ?)", goqu.I("u.username"), goqu.I("uqr.answers")).As("selected_answers"),
			// A question nobody answered has no average. Skips are stored as -1, so they stay out.
			goqu.L("COALESCE(avg(?) FILTER (WHERE ?), 0)", goqu.I("uqr.response_time"), goqu.I("uqr.is_attend")).As("avg_response_time"),
		).
		Where(goqu.Ex{"upq.active_quiz_id": activeQuizId, "upq.is_host": false}).
		GroupBy(goqu.C("question_id").Table("uqr"))

	// Define the final query

	query := model.db.From(goqu.T(QuestionTable).As("q")).
		With("quiz_response_analysis", quizResponseAnalysis).
		InnerJoin(goqu.T("quiz_response_analysis").As("a"), goqu.On(goqu.Ex{"q.id": goqu.I("a.question_id")})).
		InnerJoin(goqu.T(ActiveQuizQuestionsTable), goqu.On(goqu.I("q.id").Eq(goqu.I(ActiveQuizQuestionsTable+".question_id")))).
		Where(goqu.Ex{"active_quiz_questions.active_quiz_id": activeQuizId}).
		Order(goqu.I(ActiveQuizQuestionsTable+".order_no").Asc()).
		Select(
			goqu.C("question_id").Table("a"),
			goqu.C("question").Table("q"),
			goqu.C("options").Table("q"),
			goqu.C("question_media").Table("q"),
			goqu.C("options_media").Table("q"),
			goqu.C("resource").Table("q"),
			goqu.C("answers").Table("q"),
			goqu.C("selected_answers").Table("a"),
			goqu.C("duration_in_seconds").Table("q"),
			goqu.C("avg_response_time").Table("a"),
			goqu.C("type").Table("q"),
			goqu.L("(SELECT r.code FROM active_quizzes aq JOIN quiz_rooms r ON r.id = aq.room_id WHERE aq.id = active_quiz_questions.active_quiz_id)").As("room_code"),
		)

	rows, err := query.Executor().Query()

	if err != nil {
		if err == sql.ErrNoRows {
			return quizAnalysis, nil
		}
		return quizAnalysis, err
	}

	for rows.Next() {
		quizAnalysisRow := QuizAnalysis{}
		var options []byte
		var answers []byte
		var selectedAnswer []byte
		err := rows.Scan(&quizAnalysisRow.ID, &quizAnalysisRow.Question, &options, &quizAnalysisRow.QuestionsMedia, &quizAnalysisRow.OptionsMedia, &quizAnalysisRow.Resource, &answers, &selectedAnswer, &quizAnalysisRow.DurationInSeconds, &quizAnalysisRow.AvgResponseTime, &quizAnalysisRow.Type, &quizAnalysisRow.RoomCode)
		if err != nil {

			return nil, err
		}

		err = json.Unmarshal(options, &quizAnalysisRow.Options)

		if err != nil {
			return nil, err
		}

		err = json.Unmarshal(selectedAnswer, &quizAnalysisRow.SelectedAnswers)

		if err != nil {
			return nil, err
		}

		err = json.Unmarshal(answers, &quizAnalysisRow.CorrectAnswers)

		if err != nil {
			return nil, err
		}

		quizAnalysis = append(quizAnalysis, quizAnalysisRow)
	}

	return quizAnalysis, err
}

// visibleReports is the ended sessions userId may read the report of, narrowed by the filter;
// eligible keeps those a player answered in.
func (model *QuizModel) visibleReports(filter ReportFilter, userId string) (visible, eligible *goqu.SelectDataset) {
	visible = model.db.From(goqu.T(ActiveQuizzesTable).As("aq")).
		InnerJoin(goqu.T(QuizzesTable).As("q"), goqu.On(goqu.Ex{"q.id": goqu.I("aq.quiz_id")})).
		Where(ReportVisibleTo(userId), goqu.I("aq.activated_to").IsNotNull())
	if filter.Name != "" {
		visible = visible.Where(goqu.Func("LOWER", goqu.I("q.title")).Like("%" + strings.ToLower(filter.Name) + "%"))
	}
	if filter.Date != "" {
		visible = visible.Where(goqu.I("aq.activated_from").Gte(filter.Date))
	}
	if filter.To != "" {
		visible = visible.Where(goqu.I("aq.activated_from").Lt(filter.To))
	}
	answered := model.db.From(goqu.T(UserPlayedQuizTable).As("p")).
		Join(goqu.T(UserQuizResponsesTable).As("r"), goqu.On(goqu.Ex{"r.user_played_quiz_id": goqu.I("p.id")})).
		Join(goqu.T(ActiveQuizQuestionsTable).As("qq"), goqu.On(goqu.Ex{
			"qq.active_quiz_id": goqu.I("p.active_quiz_id"), "qq.question_id": goqu.I("r.question_id"),
		})).
		Where(goqu.Ex{"p.active_quiz_id": goqu.I("aq.id"), "p.is_host": false}).
		Select(goqu.L("1"))
	return visible, visible.Where(goqu.L("EXISTS ?", answered))
}

// reportStats is one row per session of candidates with its totals. Only answers by players to
// questions in that session count.
func (model *QuizModel) reportStats(candidates *goqu.SelectDataset) *goqu.SelectDataset {
	candidates = candidates.Select("aq.id", "aq.quiz_id", "aq.activated_from", "aq.activated_to", "q.title", "q.description")
	return model.db.From(candidates.As("c")).
		Join(goqu.T(UserPlayedQuizTable).As("p"), goqu.On(goqu.Ex{
			"p.active_quiz_id": goqu.I("c.id"), "p.is_host": false,
		})).
		Join(goqu.T(UserQuizResponsesTable).As("r"), goqu.On(goqu.Ex{"r.user_played_quiz_id": goqu.I("p.id")})).
		Join(goqu.T(ActiveQuizQuestionsTable).As("qq"), goqu.On(goqu.Ex{
			"qq.active_quiz_id": goqu.I("c.id"), "qq.question_id": goqu.I("r.question_id"),
		})).
		LeftJoin(goqu.T(QuestionTable).As("qn"), goqu.On(goqu.Ex{"qn.id": goqu.I("r.question_id")})).
		Select("c.id", "c.quiz_id", "c.activated_from", "c.activated_to", "c.title", "c.description",
			goqu.COUNT(goqu.DISTINCT("qq.question_id")).As("questions"),
			goqu.COUNT(goqu.DISTINCT("r.user_played_quiz_id")).As("participants"),
			goqu.SUM(goqu.Case().When(goqu.I("r.calculated_score").Gt(0), 1).
				When(goqu.I("r.calculated_score").Lte(0), 0)).As("correct_answers"),
			goqu.L("CAST(AVG(CASE WHEN qn.type = ? THEN NULL WHEN r.calculated_score > 0 THEN 100.0 ELSE 0 END) AS double precision)", constants.Survey).As("accuracy")).
		GroupBy("c.id", "c.quiz_id", "c.activated_from", "c.activated_to", "c.title", "c.description")
}

// reportOrder keeps pages stable when sessions have the same title, time or totals. A report
// without an accuracy comes last either way.
func reportOrder(order, column, id string) []exp.OrderedExpression {
	if order == "desc" {
		return []exp.OrderedExpression{goqu.I(column).Desc().NullsLast(), goqu.I(id).Desc()}
	}
	return []exp.OrderedExpression{goqu.I(column).Asc().NullsLast(), goqu.I(id).Asc()}
}

// ListReportBars is every report of the filtered list, in the list's order, without paging.
func (model *QuizModel) ListReportBars(filter ReportFilter, order, orderBy, userId string) ([]ReportBar, error) {
	bars := []ReportBar{}
	if orderBy == "" {
		orderBy = "activated_to"
	}
	visible, _ := model.visibleReports(filter, userId)
	err := model.db.From(model.reportStats(visible).As("s")).
		Select("s.id", "s.title", "s.activated_from", "s.participants", "s.accuracy").
		Order(reportOrder(order, "s."+orderBy, "s.id")...).ScanStructs(&bars)
	return bars, err
}

// addReportDetails fills in who won each session.
func (model *QuizModel) addReportDetails(reports []QuizzesAnalysis) error {
	if len(reports) == 0 {
		return nil
	}
	ids, at := make([]string, len(reports)), map[uuid.UUID]*QuizzesAnalysis{}
	for i := range reports {
		ids[i], at[reports[i].ID] = reports[i].ID.String(), &reports[i]
	}
	played := func(columns ...interface{}) *goqu.SelectDataset {
		return model.db.From(goqu.T(UserPlayedQuizTable).As("p")).
			Join(goqu.T(UserQuizResponsesTable).As("r"), goqu.On(goqu.Ex{"r.user_played_quiz_id": goqu.I("p.id")})).
			Join(goqu.T(ActiveQuizQuestionsTable).As("qq"), goqu.On(goqu.Ex{
				"qq.active_quiz_id": goqu.I("p.active_quiz_id"), "qq.question_id": goqu.I("r.question_id"),
			})).
			Where(goqu.Ex{"p.active_quiz_id": ids, "p.is_host": false}).Select(columns...)
	}

	players := []struct {
		Session uuid.UUID `db:"session"`
		Name    string    `db:"name"`
	}{}
	name := goqu.L("COALESCE(p.player_name, u.first_name, '')")
	err := played(goqu.I("p.active_quiz_id").As("session"), name.As("name")).
		Join(goqu.T(UserTable).As("u"), goqu.On(goqu.Ex{"u.id": goqu.I("p.user_id")})).
		GroupBy("p.active_quiz_id", "p.id", name).
		Having(goqu.SUM("r.calculated_score").Gt(0)).
		Order(goqu.SUM("r.calculated_score").Desc(), name.Asc()).ScanStructs(&players)
	if err != nil {
		return err
	}
	for _, player := range players {
		if row := at[player.Session]; row.Winner == nil {
			winner := player.Name
			row.Winner = &winner
		}
	}
	return nil
}

func (model *QuizModel) ListQuizzesAnalysis(filter ReportFilter, order, orderBy, userId string, page int) ([]QuizzesAnalysis, int64, error) {
	var reports []QuizzesAnalysis
	if orderBy == "" {
		orderBy = "activated_to"
	}
	sort := func(column, id string) []exp.OrderedExpression { return reportOrder(order, column, id) }
	paginate := func(query *goqu.SelectDataset) *goqu.SelectDataset {
		if page > 1 {
			query = query.Offset(uint(page-1) * constants.DefaultPageSize)
		}
		return query.Limit(constants.DefaultPageSize)
	}

	visible, eligible := model.visibleReports(filter, userId)
	count, err := eligible.Count()
	if err != nil || count == 0 {
		return reports, count, err
	}
	if page > 1 && int64(page-1) > (count-1)/constants.DefaultPageSize {
		return reports, count, nil
	}

	// Metadata sorts can page first. Sorts on report totals must compute those
	// totals for every matching session before selecting the requested page.
	candidates := visible
	metadataSort := map[string]string{
		"title": "q.title", "activated_from": "aq.activated_from", "activated_to": "aq.activated_to",
	}
	column, pageFirst := metadataSort[orderBy]
	if pageFirst {
		candidates = paginate(eligible.Order(sort(column, "aq.id")...))
	}
	stats := model.reportStats(candidates)

	if !pageFirst && orderBy != "sessions" {
		stats = paginate(stats.Order(sort(orderBy, "c.id")...))
	}
	// Combine counts the current host's ended sessions once per listed quiz.
	// Unlike the list, any player response makes a session eligible for Combine.
	reportQuizzes := model.db.From("report_rows").Select("quiz_id")
	played := model.db.From(goqu.T(UserPlayedQuizTable).As("p")).
		Join(goqu.T(UserQuizResponsesTable).As("r"), goqu.On(goqu.Ex{"r.user_played_quiz_id": goqu.I("p.id")})).
		Where(goqu.Ex{"p.active_quiz_id": goqu.I("a.id"), "p.is_host": false}).Select(goqu.L("1"))
	combined := model.db.From(goqu.T(ActiveQuizzesTable).As("a")).
		Where(goqu.I("a.quiz_id").In(reportQuizzes), goqu.I("a.admin_id").Eq(userId),
			goqu.I("a.activated_to").IsNotNull(), goqu.L("EXISTS ?", played)).
		GroupBy("a.quiz_id").Select("a.quiz_id", goqu.COUNT(goqu.Star()).As("sessions"))

	query := model.db.From(goqu.T("report_rows").As("s")).With("report_rows", stats).
		LeftJoin(combined.As("counts"), goqu.On(goqu.Ex{"counts.quiz_id": goqu.I("s.quiz_id")})).
		Select(goqu.I("s.*"), goqu.COALESCE(goqu.I("counts.sessions"), 0).As("sessions")).
		Order(sort(orderBy, "s.id")...)
	if orderBy == "sessions" {
		query = paginate(query)
	}
	if err := query.ScanStructs(&reports); err != nil {
		return reports, count, err
	}
	return reports, count, model.addReportDetails(reports)
}

// Delete quiz and and their question using `quiz_id`
func (model *QuizModel) DeleteQuizById(transaction *goqu.TxDatabase, QuizId string) error {
	// Sessions of this quiz may belong to other hosts (shared quizzes) or be a room's current round.
	activeQuizSubquery := transaction.From(ActiveQuizzesTable).Select("id").Where(goqu.Ex{"quiz_id": QuizId})

	// Rooms reference their current session and sessions reference their room. Close a room whose
	// current round is deleted: remove its members and detach its other rounds before deleting it.
	roomSubquery := transaction.From("quiz_rooms").Select("id").Where(goqu.Ex{"current_session_id": goqu.Op{"in": activeQuizSubquery}})
	_, err := transaction.Delete("quiz_room_members").Where(goqu.Ex{"room_id": goqu.Op{"in": roomSubquery}}).Executor().Exec()
	if err != nil {
		return err
	}

	_, err = transaction.Update(ActiveQuizzesTable).Set(goqu.Record{"room_id": nil}).Where(goqu.Ex{"room_id": goqu.Op{"in": roomSubquery}}).Executor().Exec()
	if err != nil {
		return err
	}

	_, err = transaction.Delete("quiz_rooms").Where(goqu.Ex{"current_session_id": goqu.Op{"in": activeQuizSubquery}}).Executor().Exec()
	if err != nil {
		return err
	}

	userPlayedQuizSubquery := transaction.From(UserPlayedQuizTable).Select("id").Where(goqu.Ex{"active_quiz_id": goqu.Op{"in": activeQuizSubquery}})

	_, err = transaction.Delete(UserQuizResponsesTable).Where(goqu.Ex{"user_played_quiz_id": goqu.Op{"in": userPlayedQuizSubquery}}).Executor().Exec()
	if err != nil {
		return err
	}

	_, err = transaction.Delete(UserPlayedQuizTable).Where(goqu.Ex{"active_quiz_id": goqu.Op{"in": activeQuizSubquery}}).Executor().Exec()
	if err != nil {
		return err
	}

	_, err = transaction.Delete(ActiveQuizQuestionsTable).Where(goqu.Ex{"active_quiz_id": goqu.Op{"in": activeQuizSubquery}}).Executor().Exec()
	if err != nil {
		return err
	}

	_, err = transaction.Delete(ActiveQuizzesTable).Where(goqu.Ex{"quiz_id": QuizId}).Executor().Exec()
	if err != nil {
		return err
	}

	_, err = transaction.Delete(SharedQuizzesTable).Where(goqu.Ex{"quiz_id": QuizId}).Executor().Exec()
	if err != nil {
		return err
	}

	questionIds := []string{}
	err = transaction.Delete(constants.QuizQuestionsTable).Where(goqu.Ex{"quiz_id": QuizId}).Returning("question_id").Executor().ScanVals(&questionIds)
	if err != nil {
		return err
	}

	err = deleteQuestionsByIds(transaction, questionIds)
	if err != nil {
		return err
	}

	err = deleteQuizById(transaction, QuizId)

	return err
}

// Delete Quiz by Id (only if no active quiz is present)
func deleteQuizById(transaction *goqu.TxDatabase, quizId string) error {

	_, err := transaction.Delete(QuizzesTable).Where(goqu.Ex{"id": quizId}).Executor().Exec()
	if err != nil {
		return err
	}

	return nil
}

// Deletes the private quizzes created by a user, with everything DeleteQuizById removes:
// sessions (also those other hosts ran from a shared quiz), rooms, shares and questions.
// It preserves any public quizzes by orphaning them (creator_id -> NULL) so another
// admin can keep managing them after the creator's account is gone.
func (model *QuizModel) DeleteCreatedQuizzesByUserId(transaction *goqu.TxDatabase, userId string) error {

	// Only hard-delete private quizzes; public ones are preserved below.
	privateQuizIds := []string{}
	err := transaction.From(QuizzesTable).Select("id").Where(goqu.Ex{"creator_id": userId, "is_public": false}).ScanVals(&privateQuizIds)
	if err != nil {
		return err
	}

	for _, quizId := range privateQuizIds {
		if err = model.DeleteQuizById(transaction, quizId); err != nil {
			return err
		}
	}

	// Preserve public quizzes: detach the departing creator so the FK to users does
	// not block the user delete, and any allowlisted admin can manage them later.
	_, err = transaction.Update(QuizzesTable).Set(goqu.Record{"creator_id": nil}).Where(goqu.Ex{"creator_id": userId, "is_public": true}).Executor().Exec()

	return err
}

// SetSoloSession snapshots the rules used for cross-attempt rankings.
func (model *QuizModel) SetSoloSession(sessionID uuid.UUID) (bool, error) {
	result, err := model.db.Exec(`UPDATE active_quizzes SET is_solo=true, quiz_version=(SELECT md5(string_agg((to_jsonb(q) || jsonb_build_object('quiz_settings',to_jsonb(qq)-'id'))::text, '' ORDER BY q.id)) FROM questions q JOIN quiz_questions qq ON qq.question_id=q.id WHERE qq.quiz_id=(SELECT quiz_id FROM active_quizzes WHERE id=$1)) WHERE id=$1 AND EXISTS(SELECT 1 FROM active_quiz_questions WHERE active_quiz_id=$1)`, sessionID)
	if err != nil {
		return false, err
	}
	count, err := result.RowsAffected()
	return count == 1, err
}
