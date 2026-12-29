package structs

import (
	"database/sql"

	"github.com/google/uuid"
)

// All response structs
// Response struct have Res prefix

type SocketResponseFormat struct {
	EventName string      `json:"event"`
	Data      interface{} `json:"data"`
}

type ResUserPlayedQuiz struct {
	Id             string         `json:"id" db:"id"`
	Title          string         `json:"title" db:"title"`
	Description    sql.NullString `json:"description" db:"description"`
	CreatedAt      string         `json:"created_at" db:"created_at"`
	TotalQuestions string         `json:"total_questions" db:"total_questions"`
	TotalCount     int64          `json:"-" db:"total_count"`
}

type ResUserPlayedQuizWithCount struct {
	Data  []ResUserPlayedQuiz `json:"data"`
	Count int64               `json:"count"`
}

type ResUserPlayedQuizAnalyticsBoard struct {
	QuestionID       uuid.UUID         `db:"question_id" json:"-"`
	PlayerName       string            `db:"player_name" json:"player_name"`
	Duration         int               `db:"duration" json:"duration"`
	RoomPlayers      int               `db:"room_players" json:"room_players"`
	RoomCorrect      int               `db:"room_correct" json:"room_correct"`
	RoomAvgTime      float64           `db:"room_avg_response_time" json:"room_avg_response_time"`
	SelectedAnswer   sql.NullString    `db:"selected_answer,omitempty" json:"selected_answer"`
	CorrectAnswer    string            `db:"correct_answer,omitempty" json:"correct_answer"`
	CalculatedScore  int               `db:"calculated_score,omitempty" json:"calculated_score"`
	IsAttend         bool              `db:"is_attend,omitempty" json:"is_attend"`
	ResponseTime     int               `db:"response_time,omitempty" json:"response_time"`
	CalculatedPoints int               `db:"calculated_points,omitempty" json:"calculated_points"`
	Question         string            `db:"question,omitempty" json:"question"`
	RawOptions       []byte            `db:"options,omitempty" json:"raw_options"`
	Options          map[string]string `db:"omitempty" json:"options"`
	QuestionsMedia   string            `db:"question_media" json:"question_media"`
	OptionsMedia     string            `db:"options_media" json:"options_media"`
	Resource         string            `db:"resource" json:"resource"`
	Points           int               `db:"points,omitempty" json:"points"`
	QuestionTypeID   int               `db:"type,omitempty" json:"question_type_id"`
	QuestionType     string            `db:"omitempty" json:"question_type"`
}

type QuestionAnalytics struct {
	QuestionId        string            `db:"question_id,omitempty" json:"question_id"`
	CorrectAnswer     string            `db:"correct_answer,omitempty" json:"correct_answer"`
	Question          string            `db:"question,omitempty" json:"question"`
	RawOptions        []byte            `db:"options,omitempty" json:"raw_options"`
	Options           map[string]string `db:"omitempty" json:"options"`
	QuestionsMedia    string            `db:"question_media" json:"question_media"`
	OptionsMedia      string            `db:"options_media" json:"options_media"`
	Resource          string            `db:"resource" json:"resource"`
	Points            int               `db:"points,omitempty" json:"points"`
	QuestionTypeID    int               `db:"type,omitempty" json:"question_type_id"`
	QuestionType      string            `db:"omitempty" json:"question_type"`
	DurationInSeconds int               `db:"duration_in_seconds" json:"duration_in_seconds"`
}

type ResQuestionAnalytics struct {
	Data              []QuestionAnalytics `json:"data"`
	QuizPlayedCount   int64               `json:"quiz_played_count"`
	IsQuizEditable    bool                `json:"is_quiz_editable"`
	Permission        string              `json:"permission"`
	QuizTitle         string              `json:"quiz_title"`
	QuizDescription   sql.NullString      `json:"quiz_description"`
	IsPublic          bool                `json:"is_public"`
	CategoryId        sql.NullString      `json:"category_id"`
	CoverImage        sql.NullString      `json:"cover_image"`
	CanEditPublicMeta bool                `json:"can_edit_public_meta"`
	Points            int16               `json:"points"`
	DurationInSeconds int                 `json:"duration_in_seconds"`
}

type ResUserWithQuizPermission struct {
	Id         string         `json:"id" db:"id"`
	SharedTo   string         `json:"shared_to" db:"shared_to"`
	FirstName  sql.NullString `json:"first_name" db:"first_name"`
	LastName   sql.NullString `json:"last_name" db:"last_name"`
	ImageKey   sql.NullString `json:"img_key" db:"img_key"`
	Permission string         `json:"permission" db:"permission"`
}

type ResGenerateAIQuestions struct {
	Topic                string       `json:"topic"`
	Difficulty           string       `json:"difficulty"`
	Language             string       `json:"language"`
	Generated            int          `json:"generated"`
	SuggestedTitle       string       `json:"suggested_title"`
	SuggestedDescription string       `json:"suggested_description"`
	Notice               string       `json:"notice,omitempty"`
	Questions            []AIQuestion `json:"questions"`
}

type ResAppendAIQuestions struct {
	Added       int      `json:"added"`
	QuestionIds []string `json:"question_ids"`
}

type ResAIStatus struct {
	MaxQuestions int `json:"max_questions"`
}

type ResAIModels struct {
	Models    []string `json:"models"`
	Filtered  int      `json:"filtered"`
	Truncated bool     `json:"truncated,omitempty"`
}

type ResAITestConnection struct {
	Ok        bool   `json:"ok"`
	Model     string `json:"model"`
	Endpoint  string `json:"endpoint"`
	LatencyMs int    `json:"latency_ms"`
	Sample    string `json:"sample,omitempty"`
}
