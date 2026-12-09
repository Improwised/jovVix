package v1

import (
	"fmt"
	"testing"

	"github.com/stretchr/testify/assert"
)

func scoreMessage(players int) map[string]any {
	rankList := make([]any, players)
	for i := range rankList {
		rankList[i] = map[string]any{"username": fmt.Sprintf("player%d", i+1), "rank": float64(i + 1)}
	}
	return map[string]any{"response": map[string]any{"data": map[string]any{"rankList": rankList}}}
}

func leaderboardData(message map[string]any) map[string]any {
	return message["response"].(map[string]any)["data"].(map[string]any)
}

func usernames(message map[string]any) []string {
	names := []string{}
	for _, row := range leaderboardData(message)["rankList"].([]any) {
		names = append(names, row.(map[string]any)["username"].(string))
	}
	return names
}

func TestTrimLeaderboardForPlayer(t *testing.T) {
	topTen := []string{"player1", "player2", "player3", "player4", "player5", "player6", "player7", "player8", "player9", "player10"}

	tests := []struct {
		name     string
		players  int
		username string
		want     []string
	}{
		{"player below the cut gets their own row last", 25, "player17", append(append([]string{}, topTen...), "player17")},
		{"player in the top rows is not repeated", 25, "player3", topTen},
		{"player on the last row of the cut is not repeated", 25, "player10", topTen},
		{"first player below the cut", 11, "player11", append(append([]string{}, topTen...), "player11")},
		{"unknown player gets only the top rows", 25, "someone", topTen},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			message := scoreMessage(test.players)

			trimLeaderboardForPlayer(message, test.username)

			assert.Equal(t, test.want, usernames(message))
			assert.Equal(t, test.players, leaderboardData(message)["totalRanked"])
			assert.Equal(t, playerLeaderboardSize, leaderboardData(message)["leaderboardSize"])
		})
	}

	t.Run("short list is left alone", func(t *testing.T) {
		message := scoreMessage(playerLeaderboardSize)

		trimLeaderboardForPlayer(message, "player1")

		assert.Equal(t, topTen, usernames(message))
		assert.NotContains(t, leaderboardData(message), "totalRanked")
		assert.NotContains(t, leaderboardData(message), "leaderboardSize")
	})

	t.Run("payload without a rank list is left alone", func(t *testing.T) {
		for _, message := range []map[string]any{
			{},
			{"response": "terminate_quiz"},
			{"response": map[string]any{"data": "terminate_quiz"}},
			{"response": map[string]any{"data": map[string]any{"rankList": nil}}},
		} {
			assert.NotPanics(t, func() { trimLeaderboardForPlayer(message, "player1") })
		}
	})
}
