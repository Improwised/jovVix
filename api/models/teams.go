package models

import (
	"github.com/doug-martin/goqu/v9"
	"github.com/google/uuid"
)

type TeamRank struct {
	Rank    int   `db:"rank" json:"rank"`
	Team    int   `db:"team" json:"team"`
	Score   int64 `db:"score" json:"score"`
	Players int   `db:"players" json:"players"`
}

// AssignTeam gives a teamless participant their team from the room's previous quiz,
// or else the smallest team. The caller must hold the session row lock.
func AssignTeam(tx *goqu.TxDatabase, participant uuid.UUID) error {
	_, err := tx.Exec(`UPDATE user_played_quizzes p SET team=COALESCE(
 (SELECT prev.team FROM user_played_quizzes prev JOIN active_quizzes pa ON pa.id=prev.active_quiz_id WHERE pa.room_id=a.room_id AND pa.id<>a.id AND prev.user_id=p.user_id AND prev.team<=a.team_count ORDER BY pa.activated_from DESC LIMIT 1),
 (SELECT t FROM generate_series(1,a.team_count::int) t LEFT JOIN user_played_quizzes o ON o.active_quiz_id=a.id AND o.team=t GROUP BY t ORDER BY count(o.id),t LIMIT 1))
 FROM active_quizzes a WHERE a.id=p.active_quiz_id AND p.id=$1 AND p.team IS NULL AND a.team_count>0`, participant)
	return err
}

// GetTeamRanks totals the members' scores per team. The id is a session, or a room
// for the total over its finished quizzes. Without team mode the list is empty.
func GetTeamRanks(db *goqu.Database, id uuid.UUID) ([]TeamRank, error) {
	teams := []TeamRank{}
	err := db.ScanStructs(&teams, `SELECT p.team,COALESCE(sum(r.calculated_score),0) AS score,count(DISTINCT p.user_id) AS players,dense_rank() OVER(ORDER BY COALESCE(sum(r.calculated_score),0) DESC) AS rank
 FROM active_quizzes a JOIN user_played_quizzes p ON p.active_quiz_id=a.id LEFT JOIN user_quiz_responses r ON r.user_played_quiz_id=p.id
 WHERE (a.id=$1 OR (a.room_id=$1 AND NOT a.is_active)) AND p.is_host=false AND p.team IS NOT NULL
 GROUP BY p.team ORDER BY score DESC,p.team`, id)
	return teams, err
}
