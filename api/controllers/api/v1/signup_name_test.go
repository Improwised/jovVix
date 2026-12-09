package v1

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/Improwised/jovvix/api/config"
	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	"github.com/gofiber/fiber/v2"
	"go.uber.org/zap"
)

func TestRegisteredSignupNamePostgres(t *testing.T) {
	db := newUserTestDatabase(t)
	if _, err := db.Exec(`
		INSERT INTO users (id, first_name, last_name, email, username)
		VALUES ('existing', 'Existing', 'User', 'existing@example.test', 'Existing')`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(readUserTestMigration(t, "20261201120000_widen_users_username.up.sql")); err != nil {
		t.Fatal(err)
	}

	name := strings.Repeat("𠮷", 32)
	identities := map[string]string{"first": name, "duplicate": name, "too-long": name + "𠮷"}
	kratos := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		cookie, err := req.Cookie(constants.KratosCookie)
		if req.URL.Path != "/sessions/whoami" || err != nil {
			http.Error(w, "unexpected Kratos request", http.StatusBadRequest)
			return
		}
		firstName, ok := identities[cookie.Value]
		if !ok {
			http.Error(w, "unknown test session", http.StatusUnauthorized)
			return
		}
		session := config.KratosUserDetails{}
		session.Identity.ID = cookie.Value
		session.Identity.Traits.Name.First = firstName
		session.Identity.Traits.Name.Last = "User"
		session.Identity.Traits.Email = cookie.Value + "@example.test"
		session.Identity.CreatedAt = "2026-12-01T00:00:00Z"
		session.Identity.UpdatedAt = session.Identity.CreatedAt
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(session)
	}))
	t.Cleanup(kratos.Close)

	ctrl, err := NewAuthController(goqu.New("postgres", db), zap.NewNop(), config.AppConfig{
		Kratos: config.KratosConfig{BaseUrl: kratos.URL},
		WebUrl: "http://localhost",
	})
	if err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	app.Get("/kratos/auth", ctrl.DoKratosAuth)
	signUp := func(session string, wantStatus int) {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/kratos/auth", nil)
		req.AddCookie(&http.Cookie{Name: constants.KratosCookie, Value: session})
		res, err := app.Test(req, 5000)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != wantStatus {
			t.Fatalf("%s: got status %d, want %d", session, res.StatusCode, wantStatus)
		}
	}
	readSignup := func(id string) (string, string) {
		t.Helper()
		var firstName, username string
		if err := db.QueryRow("SELECT first_name, username FROM users WHERE kratos_id = $1", id).Scan(&firstName, &username); err != nil {
			t.Fatal(err)
		}
		return firstName, username
	}

	signUp("first", http.StatusFound)
	if firstName, username := readSignup("first"); firstName != name || username != name {
		t.Fatalf("first signup should store the full name, got %q / %q", firstName, username)
	}
	signUp("duplicate", http.StatusFound)
	firstName, username := readSignup("duplicate")
	if firstName != name || !utf8.ValidString(username) || utf8.RuneCountInString(username) != 32 ||
		!strings.HasPrefix(username, strings.Repeat("𠮷", 27)+"_") {
		t.Fatalf("duplicate signup should retain the first name and save a distinct 32-character username, got %q / %q", firstName, username)
	}
	signUp("too-long", http.StatusBadRequest)

	rollback := readUserTestMigration(t, "20261201120000_widen_users_username.down.sql")
	if _, err := db.Exec(rollback); err == nil {
		t.Fatal("rollback should reject existing usernames longer than 12 characters")
	}
	if _, got := readSignup("first"); got != name {
		t.Fatalf("rollback changed the stored username to %q", got)
	}
	if _, err := db.Exec("DELETE FROM users WHERE kratos_id IS NOT NULL"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(rollback); err != nil {
		t.Fatalf("rollback when all users fit: %v", err)
	}
	var existing string
	if err := db.QueryRow("SELECT username FROM users WHERE id = 'existing'").Scan(&existing); err != nil || existing != "Existing" {
		t.Fatalf("retained username: %q, %v", existing, err)
	}
}
