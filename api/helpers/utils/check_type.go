package quizUtilsHelper

import (
	"errors"
	"fmt"
	"strconv"

	"github.com/Improwised/jovvix/api/constants"
)

/*
1 - Single Answer
2 - Survey
3 - Multiple Answer
*/

// add other types to first constants and then here
var questionTypeIDs = map[string]int{
	constants.SingleAnswerString:   constants.SingleAnswer,
	constants.SurveyString:         constants.Survey,
	constants.MultipleAnswerString: constants.MultipleAnswer,
}

// function to check if passed type exist as a type or not
func CheckQuestionType(questionType string) (int, error) {
	if id, ok := questionTypeIDs[questionType]; ok {
		return id, nil
	}
	return 0, errors.New(constants.ErrQuestionType)
}

// function to get the string when number is provided
func GetQuestionType(typeNumber int) (string, error) {
	for questionType, id := range questionTypeIDs {
		if id == typeNumber {
			return questionType, nil
		}
	}
	return "", errors.New(constants.ErrQuestionId)
}

// ValidateQuestionAnswers checks a question's type and, for a multiple answer
// question, that it has two or more correct answers that are existing options.
func ValidateQuestionAnswers(questionType int, options map[string]string, answers []int) error {
	if _, err := GetQuestionType(questionType); err != nil {
		return errors.New(constants.ErrQuestionType)
	}
	if questionType != constants.MultipleAnswer {
		return nil
	}
	distinct := map[int]bool{}
	for _, answer := range answers {
		if _, ok := options[strconv.Itoa(answer)]; !ok {
			return fmt.Errorf("%s (option %d does not exist)", constants.ErrInvalidCorrectAnswer, answer)
		}
		if distinct[answer] {
			return fmt.Errorf("%s (option %d is repeated)", constants.ErrInvalidCorrectAnswer, answer)
		}
		distinct[answer] = true
	}
	if len(distinct) < 2 {
		return errors.New(constants.ErrMultipleAnswerLength)
	}
	return nil
}
