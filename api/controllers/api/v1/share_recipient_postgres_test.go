package v1

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	"github.com/Improwised/jovvix/api/services"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
	"go.uber.org/zap"
)

// TestShareRecipientPostgresMailpit uses a temporary schema and a local Mailpit.
func TestShareRecipientPostgresMailpit(t *testing.T) {
	dsn, mailpitURL := os.Getenv("JOVVIX_TEST_DSN"), os.Getenv("JOVVIX_TEST_MAILPIT_URL")
	if dsn == "" || mailpitURL == "" {
		t.Skip("set JOVVIX_TEST_DSN and JOVVIX_TEST_MAILPIT_URL")
	}
	admin, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close()
	schema := "share_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.Exec("CREATE SCHEMA " + schema); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := admin.Exec("DROP SCHEMA " + schema + " CASCADE"); err != nil {
			t.Errorf("cleanup schema: %v", err)
		}
	}()
	sep := "?"
	if strings.Contains(dsn, "?") {
		sep = "&"
	}
	db, err := sql.Open("postgres", dsn+sep+"search_path="+schema)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(`CREATE TABLE users (email text, kratos_id uuid); CREATE TABLE shared_quizzes (id uuid PRIMARY KEY, quiz_id uuid, shared_to text, shared_by text, permission text, UNIQUE (quiz_id, shared_to));`)
	if err != nil {
		t.Fatal(err)
	}
	email := "share-test-" + uuid.NewString() + "@example.test"
	_, err = db.Exec(`INSERT INTO users VALUES ($1,$2), ('guest@example.test',NULL)`, email, uuid.NewString())
	if err != nil {
		t.Fatal(err)
	}
	gdb := goqu.New("postgres", db)
	userModel, err := models.InitUserModel(gdb, zap.NewNop())
	if err != nil {
		t.Fatal(err)
	}
	smtp := config.SMTPConfig{SmtpHost: "127.0.0.1", SmtpPort: "1025", EmailFrom: "jovvix@example.test"}
	ctrl := &SharedQuizzes{userModel: &userModel, sharedQuizzesModel: models.InitSharedQuizzesModel(gdb, zap.NewNop()), emailService: services.NewEmailService(zap.NewNop(), &smtp), logger: zap.NewNop(), config: &config.AppConfig{WebUrl: "http://localhost:5000"}}
	app := fiber.New()
	app.Post("/shared/:quiz_id", func(c *fiber.Ctx) error {
		c.Locals(constants.ContextUser, models.User{ID: "owner", Email: "owner@example.test"})
		return ctrl.ShareQuiz(c)
	})
	quizID := uuid.NewString()
	submit := func(address string) (*http.Response, map[string]any) {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/shared/"+quizID, strings.NewReader(`{"email":"`+address+`","permission":"read"}`))
		req.Header.Set("Content-Type", "application/json")
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var body map[string]any
		if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
			t.Fatal(err)
		}
		return resp, body
	}
	for _, address := range []string{"missing@example.test", "guest@example.test"} {
		resp, _ := submit(address)
		if resp.StatusCode != 400 {
			t.Fatalf("%s: got status %d", address, resp.StatusCode)
		}
	}
	resp, body := submit(strings.ToUpper(email))
	if resp.StatusCode != 200 || body["notification_sent"] != true {
		t.Fatalf("share: status %d, body %v", resp.StatusCode, body)
	}
	var count int
	var stored string
	if err := db.QueryRow(`SELECT count(*), min(shared_to) FROM shared_quizzes`).Scan(&count, &stored); err != nil {
		t.Fatal(err)
	}
	if count != 1 || stored != email {
		t.Fatalf("shares = %d, email = %s", count, stored)
	}
	mailResp, err := http.Get(strings.TrimRight(mailpitURL, "/") + "/api/v1/search?query=" + url.QueryEscape("to:"+email))
	if err != nil {
		t.Fatal(err)
	}
	defer mailResp.Body.Close()
	var mail struct {
		Count int `json:"count"`
	}
	if err := json.NewDecoder(mailResp.Body).Decode(&mail); err != nil {
		t.Fatal(err)
	}
	if mailResp.StatusCode != 200 || mail.Count != 1 {
		t.Fatalf("Mailpit: status %d, messages %d", mailResp.StatusCode, mail.Count)
	}
}
