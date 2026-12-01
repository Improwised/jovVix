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
	"unicode/utf8"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/postgres"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	_ "github.com/lib/pq"
	"go.uber.org/zap"
)

func newUserTestDatabase(t *testing.T) *sql.DB {
	t.Helper()
	dsn := os.Getenv("JOVVIX_TEST_DSN")
	if dsn == "" {
		t.Skip("set JOVVIX_TEST_DSN to run the user Postgres tests")
	}
	admin, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Close() })
	schema := "user_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err = admin.Exec("CREATE SCHEMA " + schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Exec("DROP SCHEMA " + schema + " CASCADE") })
	sep := "?"
	if strings.Contains(dsn, "?") {
		sep = "&"
	}
	db, err := sql.Open("postgres", dsn+sep+"search_path="+schema)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	for _, file := range []string{
		"000001_create_user_table.up.sql",
		"20240213163802_create_username_column.up.sql",
		"20240213191111_remove_unique_users_email.up.sql",
		"20240214191648_remove_not_null_users_email.up.sql",
		"20240926151621_alter_users_add_img_key_column.up.sql",
	} {
		if _, err := db.Exec(readUserTestMigration(t, file)); err != nil {
			t.Fatalf("apply %s: %v", file, err)
		}
	}
	return db
}

func readUserTestMigration(t *testing.T, filename string) string {
	t.Helper()
	contents, err := os.ReadFile("../../../database/migrations/" + filename)
	if err != nil {
		t.Fatal(err)
	}
	return string(contents)
}

// GitHub #402: the join page sends the player's name URL-encoded in the path.
// Guests can join with spaces and non-Latin names, within the 12-character
// guest limit, after the registered username column has been widened.
func TestCreateGuestUserNamesPostgres(t *testing.T) {
	db := newUserTestDatabase(t)
	if _, err := db.Exec(readUserTestMigration(t, "20261201120000_widen_users_username.up.sql")); err != nil {
		t.Fatal(err)
	}

	ctrl, err := NewUserController(goqu.New("postgres", db), zap.NewNop(), config.AppConfig{
		Secret:    "test-secret-at-least-32-bytes-long!!",
		JWTIssuer: "test",
		Kratos:    config.KratosConfig{CookieExpirationTime: "1h"},
	})
	if err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	app.Post("/user/:"+constants.Username, ctrl.CreateGuestUser)

	join := func(name string) (int, string) {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/user/"+url.PathEscape(name)+"?avatar_name=Destiny", nil)
		res, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		var body struct {
			Data struct {
				Username string `json:"username"`
			} `json:"data"`
		}
		_ = json.NewDecoder(res.Body).Decode(&body)
		return res.StatusCode, body.Data.Username
	}

	for _, name := range []string{
		"Phone Player", // 12 characters, 14 once encoded
		"Raj K",        // short name with a space
		"राजेश कुमार",  // Devanagari with a space
		"ઉર્વશી",       // Gujarati
		"Aditi 🎉",      // emoji
	} {
		t.Run(name, func(t *testing.T) {
			status, got := join(name)
			if status != http.StatusOK || got != name {
				t.Fatalf("first join: got %d %q, want 200 %q", status, got, name)
			}
			// A second player with the same name gets a suffixed username.
			status, got = join(name)
			if status != http.StatusOK || got == name || !utf8.ValidString(got) || utf8.RuneCountInString(got) > 12 {
				t.Fatalf("duplicate join: got %d %q, want 200 with a new valid name of at most 12 characters", status, got)
			}
		})
	}

	if status, _ := join("Thirteen char"); status != http.StatusBadRequest {
		t.Fatalf("13-character guest join after migration: got %d, want 400", status)
	}
}

// Names longer than the guest limit are a 400, refused before any insert,
// so this runs without a database.
func TestCreateGuestUserRefusesBadNames(t *testing.T) {
	app := fiber.New()
	app.Post("/user/:"+constants.Username, (&UserController{logger: zap.NewNop()}).CreateGuestUser)
	for _, path := range []string{
		"/user/" + url.PathEscape("Thirteen char"),
		"/user/" + url.PathEscape("राजेश कुमार यादव"),
		"/user/bad%zzname",
	} {
		req := httptest.NewRequest(http.MethodPost, "/user/x?avatar_name=Destiny", nil)
		// app.Test sends RequestURI as written; NewRequest refuses an invalid escape.
		req.RequestURI = path + "?avatar_name=Destiny"
		res, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != http.StatusBadRequest {
			t.Fatalf("%s: got %d, want 400", path, res.StatusCode)
		}
	}
}
