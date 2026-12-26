package models

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	quizUtilsHelper "github.com/Improwised/jovvix/api/helpers/utils"
	"github.com/doug-martin/goqu/v9"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

const ActiveQuizzesTable = "active_quizzes"

// ActiveQuiz model
type ActiveQuiz struct {
	TeamCount            int            `json:"team_count" db:"team_count"`
	SoloCompleted        bool           `json:"-" db:"solo_completed"`
	IsSolo               bool           `json:"is_solo" db:"is_solo"`
	QuizVersion          string         `json:"quiz_version" db:"quiz_version"`
	RoomID               sql.NullString `json:"room_id" db:"room_id"`
	ID                   uuid.UUID      `json:"id" db:"id"`
	InvitationCode       sql.NullInt32  `json:"invitation_code" db:"invitation_code"`
	Title                string         `json:"title,omitempty" db:"title"`
	QuizID               uuid.UUID      `json:"quiz_id" db:"quiz_id"`
	AdminID              string         `json:"admin_id,omitempty" db:"admin_id"`
	ActivatedTo          sql.NullTime   `json:"activated_to,omitempty" db:"activated_to"`
	ActivatedFrom        sql.NullTime   `json:"activated_from,omitempty" db:"activated_from"`
	IsActive             bool           `json:"is_active" db:"is_active"`
	QuizAnalysis         sql.NullString `json:"quiz_analysis,omitempty" db:"quiz_analysis"`
	CurrentQuestion      sql.NullString `json:"current_question" db:"current_question"`
	IsQuestionActive     sql.NullBool   `json:"is_question_active" db:"is_question_active"`
	QuestionDeliveryTime sql.NullTime   `json:"question_time" db:"question_delivery_time"`
	CreatedAt            time.Time      `json:"created_at,omitempty" db:"created_at,omitempty"`
	UpdatedAt            time.Time      `json:"updated_at,omitempty" db:"updated_at,omitempty"`
}

// ActiveSessionSummary model
type ActiveSessionSummary struct {
	RoomID         *string    `json:"room_id" db:"room_id"`
	IsActive       bool       `json:"is_active" db:"is_active"`
	ID             uuid.UUID  `json:"id" db:"id"`
	Title          string     `json:"title" db:"title"`
	QuizID         uuid.UUID  `json:"quiz_id" db:"quiz_id"`
	InvitationCode *int32     `json:"invitation_code" db:"invitation_code"`
	ActivatedFrom  *time.Time `json:"activated_from" db:"activated_from"`
}

// ActiveQuizModel implements quiz session related database operations
type ActiveQuizModel struct {
	db          *goqu.Database
	defaultUUID uuid.UUID
	logger      *zap.Logger
}

// InitActiveQuizModel initializes the ActiveQuizModel
func InitActiveQuizModel(goqu *goqu.Database, logger *zap.Logger) *ActiveQuizModel {
	var uuid = uuid.UUID{}
	return &ActiveQuizModel{db: goqu, defaultUUID: uuid, logger: logger}
}

func (model *ActiveQuizModel) CreateActiveQuiz(title string, quizID string, adminID string, activatedTo sql.NullTime, activatedFrom sql.NullTime) (uuid.UUID, error) {

	if activatedFrom.Valid && activatedFrom.Time.Before(time.Now()) {
		return model.defaultUUID, fmt.Errorf("session can not start with %s", activatedTo.Time)
	}

	if activatedFrom.Valid && activatedTo.Time.Before(activatedTo.Time) {
		return model.defaultUUID, fmt.Errorf("can not ends session before starting")
	}

	id, err := uuid.NewUUID()

	if err != nil {
		return model.defaultUUID, err
	}

	record := goqu.Record{
		"id":             id,
		"title":          title,
		"quiz_id":        quizID,
		"admin_id":       adminID,
		"activated_to":   activatedTo,
		"activated_from": activatedFrom,
	}

	if activatedFrom.Valid {
		record["activated_from"] = nil
		record["activated_to"] = nil
	}

	if activatedTo.Valid {
		record["activated_to"] = nil
	}

	_, err = model.db.Insert(ActiveQuizzesTable).Rows(record).Executor().Exec()

	if err != nil {
		return model.defaultUUID, err
	}

	return id, nil
}

func (model *ActiveQuizModel) GetSessionByCode(invitationCode string) (ActiveQuiz, error) {
	var activeQuiz ActiveQuiz = ActiveQuiz{}

	found, err := model.db.Select("*").From(ActiveQuizzesTable).Where(goqu.I("invitation_code").Eq(invitationCode), goqu.I("is_active").Eq(true)).Limit(1).ScanStruct(&activeQuiz)

	if err != nil {
		return activeQuiz, err
	}

	if !found {
		return activeQuiz, sql.ErrNoRows
	}

	return activeQuiz, nil
}

func (model *ActiveQuizModel) GetActiveQuizByQuizIDAndAdminID(quizID string, adminID string) (ActiveQuiz, error) {
	var activeQuiz ActiveQuiz = ActiveQuiz{}

	found, err := model.db.Select("*").From(ActiveQuizzesTable).Where(
		goqu.I("quiz_id").Eq(quizID),
		goqu.I("is_solo").Eq(false),
		goqu.I("admin_id").Eq(adminID),
		goqu.I("is_active").Eq(true),
	).Order(goqu.I("updated_at").Desc()).Limit(1).ScanStruct(&activeQuiz)

	if err != nil {
		return activeQuiz, err
	}

	if !found {
		return activeQuiz, sql.ErrNoRows
	}

	return activeQuiz, nil
}

func (model *ActiveQuizModel) GetActiveSessionsByAdminID(adminID string) ([]ActiveSessionSummary, error) {
	sessions := []ActiveSessionSummary{}

	err := model.db.ScanStructs(&sessions, `
		SELECT a.id,a.title,a.quiz_id,COALESCE(r.code,a.invitation_code) AS invitation_code,a.activated_from,
		       a.room_id::text AS room_id,a.is_active
		FROM active_quizzes a
		LEFT JOIN quiz_rooms r ON r.id=a.room_id
		WHERE a.admin_id=$1 AND (
		  (a.room_id IS NULL AND a.is_active=true) OR
		  (r.current_session_id=a.id AND r.closed_at IS NULL AND r.expires_at>now())
		)
		ORDER BY a.activated_from DESC,a.updated_at DESC`, adminID)

	if err != nil {
		return nil, err
	}

	return sessions, nil
}

type sessionCopyDB interface {
	ScanVals(interface{}, string, ...interface{}) error
	Insert(interface{}) *goqu.InsertDataset
}

func (model *ActiveQuizModel) GetQuestionsCopy(activeQuizId uuid.UUID, quizId string) error {
	return copySessionQuestions(model.db, activeQuizId, quizId)
}

func CopyRoomQuestions(tx *goqu.TxDatabase, activeQuizId uuid.UUID, quizId string) error {
	return copySessionQuestions(tx, activeQuizId, quizId)
}

func copySessionQuestions(db sessionCopyDB, activeQuizId uuid.UUID, quizId string) error {

	// Walk the next_question chain so playback honors admin-defined order.
	// Falls back to created_at for legacy quizzes whose chain was never populated.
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
		SELECT question_id FROM chain ORDER BY pos, created_at`

	var questionIDs []uuid.UUID
	err := db.ScanVals(&questionIDs, rawSQL, quizId)
	if err != nil {
		return err
	}

	activeQuizResponses := []goqu.Record{}
	previousRecord := goqu.Record{}
	order := 1

	for _, questionID := range questionIDs {
		id, err := uuid.NewUUID()
		if err != nil {
			return err
		}

		if _, ok := previousRecord["id"]; ok {
			previousRecord["next_question"] = questionID
			activeQuizResponses = append(activeQuizResponses, previousRecord)
		}

		previousRecord = goqu.Record{
			"id":             id,
			"question_id":    questionID,
			"active_quiz_id": activeQuizId,
			"order_no":       order,
		}

		order += 1
	}

	if _, ok := previousRecord["id"]; ok {
		previousRecord["next_question"] = uuid.NullUUID{}
		activeQuizResponses = append(activeQuizResponses, previousRecord)
	}

	if len(activeQuizResponses) == 0 {
		return sql.ErrNoRows
	}
	result, err := db.Insert(ActiveQuizQuestionsTable).Rows(activeQuizResponses).Executor().Exec()

	if err != nil {
		return err
	}

	rowsAffected, err := result.RowsAffected()

	if err != nil {
		return err
	}

	if rowsAffected == 0 {
		return sql.ErrNoRows
	}

	return nil
}

func (model *ActiveQuizModel) GetOrActivateSession(sessionId string, userId string) (ActiveQuiz, error) {
	var activeQuiz ActiveQuiz = ActiveQuiz{}
	var isOk bool = false

	transactionObj, err := model.db.Begin()

	if err != nil {
		return activeQuiz, err
	}

	defer func() {
		if isOk {
			err = transactionObj.Commit()
			if err != nil {
				model.logger.Error("error is transaction commit during GetOrActivateSession", zap.Error(err))
			}
		} else {
			err = transactionObj.Rollback()
			if err != nil {
				model.logger.Error("error is transaction commit during GetOrActivateSession", zap.Error(err))
			}
		}
	}()

	activeQuiz, err = model.GetSessionById(transactionObj, sessionId)

	if err != nil {
		return activeQuiz, err
	}

	if activeQuiz.AdminID != userId {
		return activeQuiz, fmt.Errorf(constants.Unauthenticated)
	}

	if activeQuiz.IsActive {
		isOk = true
		return activeQuiz, nil
	}

	if activeQuiz.ActivatedTo.Valid {
		return activeQuiz, fmt.Errorf(constants.ErrSessionWasCompleted)
	}

	maxTry := 10
	// handle invitation_code generation
	invitation_code, err := activateSession(transactionObj, maxTry, activeQuiz.ID, userId)

	if err != nil {
		return activeQuiz, err
	}
	isOk = (invitation_code != -1)

	if activeQuiz.IsSolo {
		activeQuiz, err = model.GetSessionById(transactionObj, sessionId)
		if err != nil {
			isOk = false
		}
		return activeQuiz, err
	}
	roomID := uuid.New()
	_, err = transactionObj.Exec(`INSERT INTO quiz_rooms(id,admin_id,code,current_session_id) VALUES($1,$2,$3,$4)`, roomID, userId, invitation_code, activeQuiz.ID)
	if err == nil {
		_, err = transactionObj.Exec(`UPDATE active_quizzes SET room_id=$1 WHERE id=$2`, roomID, activeQuiz.ID)
	}
	if err != nil {
		isOk = false
		return activeQuiz, err
	}
	activeQuiz, err = model.GetSessionById(transactionObj, sessionId)
	if err != nil {
		isOk = false
		return activeQuiz, err
	}
	return activeQuiz, nil

}

func (model *ActiveQuizModel) GetSessionById(db *goqu.TxDatabase, sessionId string) (ActiveQuiz, error) {
	var activeQuiz ActiveQuiz = ActiveQuiz{}
	found, err := db.Select("*").From(ActiveQuizzesTable).Where(goqu.I("id").Eq(sessionId)).Limit(1).ScanStruct(&activeQuiz)

	if err != nil {
		return activeQuiz, err
	}

	if !found {
		return activeQuiz, fmt.Errorf(constants.ErrSessionNotFound)
	}

	return activeQuiz, nil
}

func (model *ActiveQuizModel) GetSession(sessionId string) (ActiveQuiz, error) {
	var activeQuiz ActiveQuiz = ActiveQuiz{}
	found, err := model.db.Select("*").From(ActiveQuizzesTable).Where(goqu.I("id").Eq(sessionId)).Limit(1).ScanStruct(&activeQuiz)

	if err != nil {
		return activeQuiz, err
	}

	if !found {
		return activeQuiz, fmt.Errorf(constants.ErrSessionNotFound)
	}

	return activeQuiz, nil
}

func activateSession(transactionObj *goqu.TxDatabase, maxTry int, sessionId uuid.UUID, userId string) (int, error) {
	var err error
	var invitation_code int
	statement, err := transactionObj.Prepare(`
	update active_quizzes
		SET
			invitation_code=$3,
			is_active=true,
			activated_from=now(),
			updated_at=now()
		WHERE
			id=$1 and
			admin_id=$2 and
			is_active=false and
			not exists (
				select 1 from active_quizzes where invitation_code = $3
                UNION ALL SELECT 1 FROM quiz_rooms WHERE code = $3 limit 1
			)
		returning
			invitation_code
	`)

	if err != nil {
		return -1, err
	}

	defer statement.Close()

	for {
		invitation_code = quizUtilsHelper.GenerateRandomInt(constants.MinInvitationCode, constants.MaxInvitationCode)

		err = statement.QueryRow(sessionId, userId, invitation_code).Scan(&invitation_code)

		if err != nil {
			if err == sql.ErrNoRows {
				maxTry -= 1
				if maxTry == 0 {
					return -1, fmt.Errorf(constants.ErrMaxTryToGenerateCode)
				}
				continue
			}
			return -1, err
		}

		return invitation_code, nil
	}
}

func (model *ActiveQuizModel) Deactivate(id uuid.UUID) error {
	result, err := model.db.Update("active_quizzes").Set(goqu.Record{
		"invitation_code":    nil,
		"is_active":          false,
		"activated_to":       goqu.L("now()"),
		"current_question":   nil,
		"is_question_active": nil,
		"updated_at":         goqu.L("now()"),
	}).Where(goqu.I("id").Eq(id)).Executor().Exec()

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

func (model *ActiveQuizModel) DeactivateExpired(ttl time.Duration) (int64, error) {
	ttlSeconds := int64(ttl.Seconds())

	result, err := model.db.Update(ActiveQuizzesTable).Set(goqu.Record{
		"invitation_code":    nil,
		"is_active":          false,
		"activated_to":       goqu.L("now()"),
		"current_question":   nil,
		"is_question_active": nil,
		"updated_at":         goqu.L("now()"),
	}).Where(
		goqu.I("is_active").Eq(true),
		goqu.L("activated_from < now() - ? * interval '1 second'", ttlSeconds),
	).Executor().Exec()

	if err != nil {
		return 0, err
	}

	return result.RowsAffected()
}

func (model *ActiveQuizModel) GetCurrentActiveQuestion(id uuid.UUID) (uuid.UUID, error) {
	var currentQuestion uuid.UUID
	found, err := model.db.Select("current_question").From(ActiveQuizzesTable).Where(goqu.I("id").Eq(id), goqu.I("is_question_active").Eq(true)).ScanVal(&currentQuestion)

	if err != nil {
		return uuid.UUID{}, err
	}

	if !found {
		return uuid.UUID{}, sql.ErrNoRows
	}

	return currentQuestion, nil
}

func (model *ActiveQuizModel) IsActiveQuizPresent(QuizId string) (bool, error) {
	var activeQuiz ActiveQuiz = ActiveQuiz{}
	return model.db.Select("*").From(ActiveQuizzesTable).Where(
		goqu.I("quiz_id").Eq(QuizId),
		goqu.I("is_active").Eq(true),
	).Limit(1).ScanStruct(&activeQuiz)
}

// This function will delete all quizzes and their related data (user responses, played quizzes)
// associated with the given user (admin) identified by userId.
func (model *ActiveQuizModel) DeleteActiveQuizzesAndRelatedDataByUserId(transaction *goqu.TxDatabase, userId string) error {
	// Rooms reference their current session, and sessions reference their room.
	// Remove memberships and break that cycle inside the account deletion transaction.
	hostedRooms := transaction.From("quiz_rooms").Select("id").Where(goqu.Ex{"admin_id": userId})
	if _, err := transaction.Delete("quiz_room_members").Where(goqu.Or(
		goqu.Ex{"user_id": userId},
		goqu.Ex{"room_id": goqu.Op{"in": hostedRooms}},
	)).Executor().Exec(); err != nil {
		return err
	}
	if _, err := transaction.Update(ActiveQuizzesTable).Set(goqu.Record{"room_id": nil}).Where(
		goqu.Ex{"room_id": goqu.Op{"in": hostedRooms}},
	).Executor().Exec(); err != nil {
		return err
	}
	if _, err := transaction.Delete("quiz_rooms").Where(goqu.Ex{"admin_id": userId}).Executor().Exec(); err != nil {
		return err
	}

	activeQuizSubquery := transaction.From(ActiveQuizzesTable).Select("id").Where(goqu.Ex{"admin_id": userId})

	userPlayedQuizSubquery := transaction.From(UserPlayedQuizTable).Select("id").Where(goqu.Ex{"active_quiz_id": goqu.Op{"in": activeQuizSubquery}})

	_, err := transaction.Delete(UserQuizResponsesTable).Where(goqu.Ex{"user_played_quiz_id": goqu.Op{"in": userPlayedQuizSubquery}}).Executor().Exec()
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

	_, err = transaction.Delete(ActiveQuizzesTable).Where(goqu.Ex{"admin_id": userId}).Executor().Exec()

	return err
}
