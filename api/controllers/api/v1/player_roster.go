package v1

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/utils"
	"github.com/gofiber/contrib/websocket"
	"go.uber.org/zap"
)

// LobbyParticipant is what one player may know about another while waiting:
// the quiz name and nothing that identifies the account behind it.
type LobbyParticipant struct {
	Name string `json:"name"`
	Me   bool   `json:"me,omitempty"`
	Host bool   `json:"host,omitempty"`
}

// LobbyParticipants is the roster a player sees in the lobby. Count is the whole
// room; Players may be shorter, because large rooms only send the first names.
type LobbyParticipants struct {
	Count   int                `json:"count"`
	Players []LobbyParticipant `json:"players"`
}

// buildLobbyParticipants turns the host's roster into the player's view of it:
// the viewer first, then a host who plays along, then everyone else in join order.
// Players who dropped are left out, and a stale roster entry for the host is ignored
// because hostName alone says whether the host is playing.
func buildLobbyParticipants(roster []UserInfo, viewerID, hostID, hostName string, limit int) LobbyParticipants {
	viewerID = strings.TrimSpace(viewerID)
	hostID = strings.TrimSpace(hostID)
	hostName = strings.TrimSpace(hostName)

	var me *LobbyParticipant
	others := make([]LobbyParticipant, 0, len(roster))
	for _, player := range roster {
		id := strings.TrimSpace(player.UserId)
		if !player.IsAlive || id == hostID {
			continue
		}
		if id == viewerID {
			if me == nil {
				me = &LobbyParticipant{Name: player.UserName, Me: true}
			}
			continue
		}
		others = append(others, LobbyParticipant{Name: player.UserName})
	}

	players := make([]LobbyParticipant, 0, len(others)+2)
	if me != nil {
		players = append(players, *me)
	}
	if hostName != "" {
		players = append(players, LobbyParticipant{Name: hostName, Host: true})
	}
	players = append(players, others...)

	result := LobbyParticipants{Count: len(players), Players: players}
	if limit > 0 && len(players) > limit {
		result.Players = players[:limit]
	}
	return result
}

// lobbyRoster reads the session roster the join flow keeps in Redis.
func (qc *quizSocketController) lobbyRoster(sessionID string) []UserInfo {
	raw, err := qc.redis.PubSubModel.Client.Get(qc.redis.PubSubModel.Ctx, sessionID).Result()
	if err != nil || raw == "" {
		return nil
	}
	var roster []UserInfo
	if err := json.Unmarshal([]byte(raw), &roster); err != nil {
		qc.logger.Error("error while unmarshaling roster for the player lobby", zap.Error(err))
		return nil
	}
	return roster
}

// participatingHostName returns the host's quiz name when the host plays along,
// and "" when the host only runs the quiz.
func (qc *quizSocketController) participatingHostName(session models.ActiveQuiz) string {
	var name string
	err := qc.db.QueryRow(`SELECT COALESCE(p.player_name, u.first_name) FROM user_played_quizzes p JOIN users u ON u.id=p.user_id WHERE p.active_quiz_id=$1 AND p.user_id=$2 AND p.is_host=false LIMIT 1`, session.ID, strings.TrimSpace(session.AdminID)).Scan(&name)
	if err != nil {
		return ""
	}
	return name
}

// sendLobbyParticipants writes the roster to one waiting player.
func (qc *quizSocketController) sendLobbyParticipants(c *websocket.Conn, roster []UserInfo, viewerID, hostID, hostName string, writeJSON func(func() error) error) {
	response := QuizSendResponse{
		Component: constants.Waiting,
		Action:    constants.ActionSendParticipants,
		Data:      buildLobbyParticipants(roster, viewerID, hostID, hostName, constants.MaxLobbyParticipantNames),
	}
	err := writeJSON(func() error {
		return utils.JSONSuccessWs(c, constants.EventParticipants, response)
	})
	if err != nil {
		qc.logger.Error(fmt.Sprintf("socket error sending participants: %s event, %s action", constants.EventParticipants, response.Action), zap.Error(err))
	}
}

// publishParticipantsChanged tells waiting players to refresh their roster after a
// change the join and disconnect channels do not carry, such as the host joining in.
func (qc *quizSocketController) publishParticipantsChanged(sessionID string) {
	if qc.redis == nil || qc.redis.PubSubModel == nil {
		return
	}
	channel := fmt.Sprintf("%s-%s", constants.ChannelParticipantsChanged, sessionID)
	if err := qc.redis.PubSubModel.Client.Publish(qc.redis.PubSubModel.Ctx, channel, constants.ChannelParticipantsChanged).Err(); err != nil {
		qc.logger.Error("error publishing participants change", zap.Error(err))
	}
}
