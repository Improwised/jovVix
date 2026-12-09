package utils

import (
	"database/sql"
	"math"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/pkg/structs"
)

func CalculatePointsAndScore(userAnswer structs.ReqAnswerSubmit, answers []int, answerPoints int16, answerDurationInSeconds, questionType int) (sql.NullInt16, int) {

	var points sql.NullInt16 = sql.NullInt16{}
	var remainingTime int
	var remainingTimeFloat float64
	var timePoints int
	var basePoint int = 500
	var finalScore int = 0

	// check type of the question
	actualAnswerLen := len(answers)
	userAnswerLen := len(userAnswer.AnswerKeys)

	// if not attempted
	if userAnswerLen == 0 {
		return points, finalScore
	}

	points.Valid = true
	// multiple answer: only the exact set of correct keys scores, as a single answer would
	if questionType == constants.MultipleAnswer {
		if sameKeySet(answers, userAnswer.AnswerKeys) {
			points.Int16 = answerPoints
			remainingTime = (answerDurationInSeconds * 1000) - userAnswer.ResponseTime
			remainingTimeFloat = math.Round(float64(remainingTime) / 1000)
			timePoints = int(math.Round((remainingTimeFloat * 400) / float64(answerDurationInSeconds)))
			finalScore = timePoints + basePoint + int(points.Int16*100)
		}
		return points, finalScore
	}

	// for mcq type question
	if actualAnswerLen == 1 {
		if answers[0] == userAnswer.AnswerKeys[0] {
			points.Int16 = answerPoints
			remainingTime = (answerDurationInSeconds * 1000) - userAnswer.ResponseTime
			remainingTimeFloat = math.Round(float64(remainingTime) / 1000)
			timePoints = int(math.Round((remainingTimeFloat * 400) / float64(answerDurationInSeconds)))
			finalScore = timePoints + basePoint + int(points.Int16*100)
			return points, finalScore
		}
		return points, finalScore
	} else if questionType == constants.Survey {
		points.Int16 = answerPoints
		remainingTime = (answerDurationInSeconds * 1000) - userAnswer.ResponseTime
		remainingTimeFloat = math.Round(float64(remainingTime) / 1000)
		timePoints = int(math.Round((remainingTimeFloat * 400) / float64(answerDurationInSeconds)))
		finalScore = timePoints + basePoint + int(points.Int16*100)
		return points, finalScore
	}

	var noOfMatches int = 0
	for _, actualAnswer := range answers {
		for _, userAnswer := range userAnswer.AnswerKeys {
			if actualAnswer == userAnswer {
				noOfMatches += 1
				if noOfMatches == userAnswerLen {
					break
				}
			}
		}
	}

	points.Int16 = int16(noOfMatches) * answerPoints
	return points, finalScore
}

// sameKeySet reports whether both lists hold the same option keys, ignoring order and repeats.
func sameKeySet(want, got []int) bool {
	wantSet := map[int]bool{}
	for _, key := range want {
		wantSet[key] = true
	}
	gotSet := map[int]bool{}
	for _, key := range got {
		if !wantSet[key] {
			return false
		}
		gotSet[key] = true
	}
	return len(gotSet) == len(wantSet)
}

func CalculateStreakScore(streakCount, score int) (int, int) {

	// reset streak if score is 0
	if score <= 0 {
		return score, 0
	}

	// dont add bonus if streak is 0
	if streakCount <= 0 {
		return score, streakCount + 1
	}

	// Add streak count score in final score
	streakScore := (constants.StreakBaseScore * streakCount * 10) / 100
	finalScore := score + constants.StreakBaseScore + streakScore

	return finalScore, streakCount + 1
}
