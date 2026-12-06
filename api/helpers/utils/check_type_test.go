package quizUtilsHelper

import (
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/stretchr/testify/assert"
)

func TestCheckQuestionType(t *testing.T) {
	// test for static string
	questionType := "single answer"

	questionID, err := CheckQuestionType(questionType)

	assert.NoError(t, err)
	assert.Equal(t, constants.SingleAnswer, questionID, "Expected result to be %d, but got %d", constants.SingleAnswer, questionID)

	// test for string from constants
	questionType = constants.SurveyString

	questionID, err = CheckQuestionType(questionType)

	assert.NoError(t, err)
	assert.Equal(t, constants.Survey, questionID, "Expected result to be %d, but got %d", constants.Survey, questionID)

	// test for a type which is not there in the map
	questionType = "multi answer"

	questionID, err = CheckQuestionType(questionType)

	assert.Error(t, err)
	assert.Equal(t, 0, questionID, "Expected result to be %d, but got %d", 0, questionID)
}

func TestGetTypeNumber(t *testing.T) {
	typeNumber := constants.SingleAnswer

	questionType, err := GetQuestionType(typeNumber)

	assert.NoError(t, err)
	assert.Equal(t, constants.SingleAnswerString, questionType, "Expected result to be %s, but got %s", constants.SingleAnswerString, questionType)

	typeNumber = constants.Survey

	questionType, err = GetQuestionType(typeNumber)

	assert.NoError(t, err)
	assert.Equal(t, constants.SurveyString, questionType, "Expected result to be %s, but got %s", constants.SurveyString, questionType)

	typeNumber = 145

	questionType, err = GetQuestionType(typeNumber)

	assert.Error(t, err)
	assert.Equal(t, "", questionType, "Expected result to be %s, but got %s", "", questionType)

	typeNumber = 0

	questionType, err = GetQuestionType(typeNumber)

	assert.Error(t, err)
	assert.Equal(t, "", questionType, "Expected result to be %s, but got %s", "", questionType)
}

func TestMultipleAnswerType(t *testing.T) {
	id, err := CheckQuestionType("multiple answer")
	assert.NoError(t, err)
	assert.Equal(t, constants.MultipleAnswer, id)

	name, err := GetQuestionType(constants.MultipleAnswer)
	assert.NoError(t, err)
	assert.Equal(t, constants.MultipleAnswerString, name)
}

func TestValidateQuestionAnswers(t *testing.T) {
	options := map[string]string{"1": "Go", "2": "HTML", "3": "Rust", "4": "CSS"}

	cases := []struct {
		name         string
		questionType int
		answers      []int
		wantErr      string
	}{
		{"multiple answer with two correct", constants.MultipleAnswer, []int{1, 3}, ""},
		{"multiple answer with one correct", constants.MultipleAnswer, []int{2}, constants.ErrMultipleAnswerLength},
		{"multiple answer with a repeated key", constants.MultipleAnswer, []int{1, 1}, "repeated"},
		{"multiple answer with a repeat among two keys", constants.MultipleAnswer, []int{1, 1, 3}, "repeated"},
		{"multiple answer with a missing option", constants.MultipleAnswer, []int{1, 9}, constants.ErrInvalidCorrectAnswer},
		{"unknown type", 7, []int{1}, constants.ErrQuestionType},
		{"zero type", 0, []int{1}, constants.ErrQuestionType},
		{"single answer keeps its rules", constants.SingleAnswer, []int{1}, ""},
		{"survey keeps its rules", constants.Survey, []int{1, 2, 3, 4}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			err := ValidateQuestionAnswers(c.questionType, options, c.answers)
			if c.wantErr == "" {
				assert.NoError(t, err)
				return
			}
			if assert.Error(t, err) {
				assert.Contains(t, err.Error(), c.wantErr)
			}
		})
	}
}
