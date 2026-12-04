package v1

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	"github.com/gofiber/fiber/v2"
	_ "github.com/mattn/go-sqlite3"
	"go.uber.org/zap"
)

type shareTestMailer struct {
	err error
	to  string
}

func (m *shareTestMailer) SendEmail(to, subject, body string) error { m.to = to; return m.err }

func TestShareQuizRecipient(t *testing.T) {
	for _, tc := range []struct {
		name, email, message string
		mailErr              error
		dropUsers            bool
		status, rows         int
		notified             bool
	}{
		{name: "unknown recipient", email: "missing@example.com", status: 400, message: "No jovVix account found for this email."},
		{name: "guest is not an account", email: "guest@example.com", status: 400, message: "No jovVix account found for this email."},
		{name: "cannot share with self", email: "OWNER@example.com", status: 400, message: "You already have access to this quiz. You can't share it with yourself."},
		{name: "registered recipient", email: "USER@example.com", status: 200, rows: 1, notified: true},
		{name: "notification failure", email: "user@example.com", mailErr: errors.New("smtp unavailable"), status: 200, rows: 1},
		{name: "lookup failure", email: "user@example.com", dropUsers: true, status: 500},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db, err := sql.Open("sqlite3", ":memory:")
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			db.SetMaxOpenConns(1)
			_, err = db.Exec(`CREATE TABLE users (email TEXT, kratos_id TEXT); INSERT INTO users VALUES ('user@example.com', 'identity'), ('guest@example.com', NULL); CREATE TABLE shared_quizzes (id TEXT, quiz_id TEXT, shared_to TEXT, shared_by TEXT, permission TEXT)`)
			if err != nil {
				t.Fatal(err)
			}
			if tc.dropUsers {
				if _, err = db.Exec(`DROP TABLE users`); err != nil {
					t.Fatal(err)
				}
			}
			gdb := goqu.New("sqlite3", db)
			userModel, err := models.InitUserModel(gdb, zap.NewNop())
			if err != nil {
				t.Fatal(err)
			}
			mailer := &shareTestMailer{err: tc.mailErr}
			ctrl := &SharedQuizzes{userModel: &userModel, sharedQuizzesModel: models.InitSharedQuizzesModel(gdb, zap.NewNop()), emailService: mailer, logger: zap.NewNop(), config: &config.AppConfig{}}
			app := fiber.New()
			app.Post("/shared/:quiz_id", func(c *fiber.Ctx) error {
				c.Locals(constants.ContextUser, models.User{ID: "owner", Email: "owner@example.com"})
				return ctrl.ShareQuiz(c)
			})
			req := httptest.NewRequest(http.MethodPost, "/shared/quiz", strings.NewReader(`{"email":"`+tc.email+`","permission":"read"}`))
			req.Header.Set("Content-Type", "application/json")
			resp, err := app.Test(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			if resp.StatusCode != tc.status {
				t.Fatalf("status = %d, want %d", resp.StatusCode, tc.status)
			}
			var body struct {
				Data             any  `json:"data"`
				NotificationSent bool `json:"notification_sent"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			var count int
			if err := db.QueryRow("SELECT COUNT(*) FROM shared_quizzes").Scan(&count); err != nil {
				t.Fatal(err)
			}
			if count != tc.rows {
				t.Fatalf("rows = %d, want %d", count, tc.rows)
			}
			if tc.rows == 1 {
				var stored string
				if err := db.QueryRow("SELECT shared_to FROM shared_quizzes").Scan(&stored); err != nil {
					t.Fatal(err)
				}
				if stored != "user@example.com" || mailer.to != stored {
					t.Fatalf("stored = %q, mailed = %q", stored, mailer.to)
				}
				if body.NotificationSent != tc.notified {
					t.Fatalf("notification_sent = %v", body.NotificationSent)
				}
			} else if mailer.to != "" {
				t.Fatalf("unexpected email to %q", mailer.to)
			}
			if tc.status == 400 && body.Data != tc.message {
				t.Fatalf("unexpected error: %v", body.Data)
			}
		})
	}
}
