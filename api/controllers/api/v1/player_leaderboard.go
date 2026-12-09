package v1

// playerLeaderboardSize is how many leading rows of the leaderboard a player receives.
const playerLeaderboardSize = 10

// trimLeaderboardForPlayer cuts a ShowScore broadcast down to the leading rows plus the
// player's own row. Sending every row to every player made the data per question grow with
// the square of the player count. The host's copy is not trimmed.
//
// The limit counts rows, not ranks: any number of players can tie on one rank.
// rankList must already be in leaderboard order.
func trimLeaderboardForPlayer(message map[string]any, username string) {
	response, ok := message["response"].(map[string]any)
	if !ok {
		return
	}
	data, ok := response["data"].(map[string]any)
	if !ok {
		return
	}
	rankList, ok := data["rankList"].([]any)
	if !ok || len(rankList) <= playerLeaderboardSize {
		return
	}

	trimmed := append([]any{}, rankList[:playerLeaderboardSize]...)
	for _, row := range rankList[playerLeaderboardSize:] {
		if entry, ok := row.(map[string]any); ok && entry["username"] == username {
			trimmed = append(trimmed, row)
			break
		}
	}

	data["rankList"] = trimmed
	// Present only on a trimmed list, so the app can say what was left out.
	data["leaderboardSize"] = playerLeaderboardSize
	data["totalRanked"] = len(rankList)
}
