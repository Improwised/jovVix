package middlewares

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"testing"

	"github.com/Improwised/jovvix/api/config"
	fiber "github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

// A docker-compose install never set MAX_QUIZ_FILE_SIZE, so every CSV import was refused as too large (#406).
func TestValidateCsvAcceptsSmallFileWhenSizeUnset(t *testing.T) {
	t.Setenv("MAX_QUIZ_FILE_SIZE", "")
	if err := os.Unsetenv("MAX_QUIZ_FILE_SIZE"); err != nil {
		t.Fatal(err)
	}
	t.Setenv("MIGRATION_DIR", "migrations") // required by GetConfig
	t.Setenv("DB_DIALECT", "sqlite3")
	t.Chdir(t.TempDir()) // no .env to load; the middleware saves the upload under ./uploads here

	m := Middleware{Config: config.GetConfig(), Logger: zap.NewNop()}
	app := fiber.New()
	app.Post("/upload", m.ValidateCsv, func(c *fiber.Ctx) error { return c.SendStatus(http.StatusOK) })

	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	h := textproto.MIMEHeader{}
	h.Set("Content-Disposition", `form-data; name="attachment"; filename="questions.csv"`)
	h.Set("Content-Type", "text/csv")
	part, err := w.CreatePart(h)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := part.Write([]byte("Question Text,Question Type\nWhat is 2+2?,single answer\n")); err != nil {
		t.Fatal(err)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}

	req := httptest.NewRequest(http.MethodPost, "/upload", &body)
	req.Header.Set("Content-Type", w.FormDataContentType())
	res, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusOK {
		raw, _ := io.ReadAll(res.Body)
		t.Fatalf("status %d, want 200: %s", res.StatusCode, raw)
	}
}
