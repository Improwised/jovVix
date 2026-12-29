package structs

import (
	"github.com/google/uuid"
)

// All request sturcts
// Request struct have Req prefix

type ReqRegisterUser struct {
	FirstName string `json:"first_name" validate:"required"`
	LastName  string `json:"last_name" validate:"required"`
	UserName  string `json:"username" validate:"required"`
	Email     string `json:"email" validate:"required,email"`
	Password  string `json:"password" validate:"required"`
}

// The limits match api/pkg/kratos/identity.schema.json: the API writes the traits directly, so Kratos
// does not validate them.
type ReqUpdateUser struct {
	FirstName string `json:"first_name" validate:"required,max=12"`
	LastName  string `json:"last_name" validate:"required,max=50"`
}

type ReqLoginUser struct {
	Email    string `json:"email" validate:"required"`
	Password string `json:"password" validate:"required"`
}

type ReqAnswerSubmit struct {
	QuestionId uuid.UUID `json:"id" validate:"required"`
	AnswerKeys []int     `json:"keys" validate:"required"`
	// Set by the server from when the question opened; what a client sends here is not used.
	ResponseTime int `json:"response_time"`
}

type ReqUpdateQuestion struct {
	Question          string            `json:"question" validate:"required"`
	Type              int               `json:"type" validate:"required"`
	Options           map[string]string `json:"options" validate:"required"`
	Answers           []int             `json:"answers" validate:"required"`
	Points            int16             `json:"points" validate:"min=0,max=20"`
	DurationInSeconds int               `json:"duration_in_seconds" validate:"required,min=1,max=300"`
	QuestionMedia     string            `json:"question_media" validate:"required"`
	OptionsMedia      string            `json:"options_media" validate:"required"`
	Resource          string            `json:"resource"`
}

type ReqCreateQuiz struct {
	Title             string `json:"title" validate:"required,max=50"`
	Description       string `json:"description"`
	Points            int16  `json:"points" validate:"omitempty,min=0,max=20"`
	DurationInSeconds int    `json:"duration_in_seconds" validate:"omitempty,min=1,max=300"`
	IsPublic          bool   `json:"is_public"`
	CategoryId        string `json:"category_id" validate:"omitempty,uuid"`
	CoverImage        string `json:"cover_image"`
}

type ReqQuizCategory struct {
	Name string `json:"name" validate:"required,max=50"`
}

type ReqUpdateQuizSettings struct {
	Points            int16    `json:"points" validate:"min=0,max=20"`
	DurationInSeconds int      `json:"duration_in_seconds" validate:"required,min=1,max=300"`
	QuestionIds       []string `json:"question_ids" validate:"omitempty,dive,uuid"`
	CategoryId        *string  `json:"category_id"`
	CoverImage        *string  `json:"cover_image"`
}

type ReqCreateQuestion struct {
	Question          string            `json:"question" validate:"required"`
	Type              int               `json:"type" validate:"required"`
	Options           map[string]string `json:"options" validate:"required"`
	Answers           []int             `json:"answers" validate:"required"`
	Points            int16             `json:"points" validate:"omitempty,min=0,max=20"`
	DurationInSeconds int               `json:"duration_in_seconds" validate:"omitempty,min=1,max=300"`
	QuestionMedia     string            `json:"question_media" validate:"required"`
	OptionsMedia      string            `json:"options_media" validate:"required"`
	Resource          string            `json:"resource"`
}

type ReqShareQuiz struct {
	Email      string `json:"email" validate:"required,email"`
	Permission string `json:"permission" validate:"required"`
}

type ReqGenerateAIQuestions struct {
	Topic             string `json:"topic" validate:"required,min=3,max=200"`
	NumberOfQuestions int    `json:"number_of_questions" validate:"required,min=1,max=50"`
	Difficulty        string `json:"difficulty" validate:"required,oneof=easy medium hard"`
	Language          string `json:"language" validate:"omitempty,oneof=english hindi gujarati marathi bengali tamil telugu spanish french german portuguese arabic chinese japanese"`
}

// AIQuestion is one generated question on the wire: the model emits it, the
// preview renders it, and the browser posts it back on save.
type AIQuestion struct {
	Question      string   `json:"question" validate:"required,max=500"`
	QuestionType  string   `json:"question_type" validate:"omitempty,oneof=single survey"`
	QuestionMedia string   `json:"question_media" validate:"omitempty,oneof=text code"`
	Resource      string   `json:"resource" validate:"omitempty,max=1200"`
	Options       []string `json:"options" validate:"required,min=2,max=5,dive,max=400"`
	OptionsMedia  string   `json:"options_media" validate:"omitempty,oneof=text code"`
	CorrectAnswer int      `json:"correct_answer" validate:"omitempty,min=1,max=5"`
}

type ReqCreateQuizFromAI struct {
	Title       string       `json:"title" validate:"required,max=50"`
	Description string       `json:"description" validate:"omitempty,max=150"`
	Questions   []AIQuestion `json:"questions" validate:"required,min=1,max=50,dive"`
}

type ReqAppendAIQuestions struct {
	Questions         []AIQuestion `json:"questions" validate:"required,min=1,max=50,dive"`
	Points            int16        `json:"points" validate:"omitempty,min=0,max=20"`
	DurationInSeconds int          `json:"duration_in_seconds" validate:"omitempty,min=1"`
}
