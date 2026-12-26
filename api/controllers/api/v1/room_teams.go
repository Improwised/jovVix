package v1

import (
	"errors"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/utils"
	"github.com/doug-martin/goqu/v9"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

var errTeamsNotReady = errors.New("At least two teams need a player before the quiz can start")

// lockLobby locks the room, then its session, in the same order as host participation.
// It reports false once the quiz has started or ended.
func lockLobby(tx *goqu.TxDatabase, roomID uuid.UUID) (roomState, bool, error) {
	r, err := roomBy(tx, "r.id", roomID, true)
	if err != nil {
		return r, false, err
	}
	var open bool
	err = tx.QueryRow(`SELECT is_active AND current_question IS NULL AND is_question_active IS NULL FROM active_quizzes WHERE id=$1 FOR UPDATE`, r.SessionID).Scan(&open)
	return r, open && r.phase() == "lobby", err
}

// SetRoomTeams deals the lobby's players evenly into count random teams; 0 turns team mode off.
func (qc *quizSocketController) SetRoomTeams(c *fiber.Ctx) error {
	user := c.Locals(constants.ContextUser).(models.User)
	id, err := uuid.Parse(c.Params("room"))
	if err != nil {
		return utils.JSONFail(c, 400, "Invalid room")
	}
	var body struct {
		Count *int `json:"count"`
	}
	if c.BodyParser(&body) != nil || body.Count == nil || (*body.Count != 0 && (*body.Count < 2 || *body.Count > 8)) {
		return utils.JSONFail(c, 400, "Choose between 2 and 8 teams")
	}
	tx, err := qc.db.Begin()
	if err != nil {
		return utils.JSONFail(c, 500, "Unable to update teams")
	}
	defer tx.Rollback()
	r, open, err := lockLobby(tx, id)
	if err != nil {
		return utils.JSONFail(c, 404, "Room not found")
	}
	if r.AdminID != user.ID {
		return utils.JSONFail(c, 403, "Only the host can change teams")
	}
	if !open {
		return utils.JSONFail(c, 409, "Teams can only change in the lobby")
	}
	if _, err = tx.Exec(`UPDATE active_quizzes SET team_count=$2 WHERE id=$1`, r.SessionID, *body.Count); err != nil {
		return utils.JSONFail(c, 500, "Unable to update teams")
	}
	_, err = tx.Exec(`UPDATE user_played_quizzes p SET team=d.team FROM (
 SELECT q.id,CASE WHEN m.left_at IS NULL THEN (row_number() OVER(PARTITION BY m.left_at IS NULL ORDER BY random())-1) % NULLIF($2::int,0)+1 END AS team
 FROM user_played_quizzes q JOIN quiz_room_members m ON m.user_id=q.user_id AND m.room_id=$3 WHERE q.active_quiz_id=$1 AND q.is_host=false) d WHERE d.id=p.id`, r.SessionID, *body.Count, r.ID)
	if err != nil {
		return utils.JSONFail(c, 500, "Unable to assign teams")
	}
	if err = tx.Commit(); err != nil {
		return utils.JSONFail(c, 500, "Unable to update teams")
	}
	return utils.JSONSuccess(c, 200, "Teams updated")
}

// SwitchTeam moves the requesting player to another team while the lobby is open.
func (qc *quizSocketController) SwitchTeam(c *fiber.Ctx) error {
	user := c.Locals(constants.ContextUser).(models.User)
	id, err := uuid.Parse(c.Params("room"))
	if err != nil {
		return utils.JSONFail(c, 400, "Invalid room")
	}
	var body struct {
		Team int `json:"team"`
	}
	if c.BodyParser(&body) != nil {
		return utils.JSONFail(c, 400, "Invalid team")
	}
	tx, err := qc.db.Begin()
	if err != nil {
		return utils.JSONFail(c, 500, "Unable to switch team")
	}
	defer tx.Rollback()
	r, open, err := lockLobby(tx, id)
	if err != nil {
		return utils.JSONFail(c, 404, "Room not found")
	}
	if !open {
		return utils.JSONFail(c, 409, "Teams can only change in the lobby")
	}
	result, err := tx.Exec(`UPDATE user_played_quizzes p SET team=$1::int FROM active_quizzes a WHERE a.id=$2 AND p.active_quiz_id=a.id AND p.user_id=$3 AND p.is_host=false AND p.team IS NOT NULL AND $1::int BETWEEN 1 AND a.team_count`, body.Team, r.SessionID, user.ID)
	if err != nil {
		return utils.JSONFail(c, 500, "Unable to switch team")
	}
	if changed, err := result.RowsAffected(); err != nil || changed == 0 {
		return utils.JSONFail(c, 400, "This team is not available")
	}
	if err = tx.Commit(); err != nil {
		return utils.JSONFail(c, 500, "Unable to switch team")
	}
	return utils.JSONSuccess(c, 200, "Team changed")
}
