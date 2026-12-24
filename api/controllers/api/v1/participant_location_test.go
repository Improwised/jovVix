package v1

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/doug-martin/goqu/v9"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	_ "github.com/mattn/go-sqlite3"
)

func TestParticipantLocationSave(t *testing.T) {
	db, err := sql.Open("sqlite3", ":memory:?_foreign_keys=on")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	for _, q := range []string{
		`CREATE TABLE user_played_quizzes(id text PRIMARY KEY, user_id text, is_host boolean)`,
		`CREATE TABLE quiz_participant_locations(user_played_quiz_id text PRIMARY KEY REFERENCES user_played_quizzes(id) ON DELETE CASCADE, latitude real, longitude real, detected_at text, city text, country text)`,
	} {
		if _, err := db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	first, second, third, host := uuid.New().String(), uuid.New().String(), uuid.New().String(), uuid.New().String()
	// A solo player is inserted as a non-host participant even though they control the quiz.
	if _, err := db.Exec(`INSERT INTO user_played_quizzes VALUES (?, 'player', false), (?, 'player', false), (?, 'player', false), (?, 'player', true)`, first, second, third, host); err != nil {
		t.Fatal(err)
	}
	ctrl := &UserPlayedQuizeController{db: goqu.New("sqlite3", db)}
	app := fiber.New()
	app.Post("/:participant_id/location", func(c *fiber.Ctx) error {
		c.Locals(constants.ContextUid, c.Get("X-User"))
		return ctrl.SaveParticipantLocation(c)
	})
	post := func(id, user, body string) int {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/"+id+"/location", strings.NewReader(body))
		req.Header.Set("X-User", user)
		req.Header.Set("Content-Type", "application/json")
		resp, err := app.Test(req, 10000)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		return resp.StatusCode
	}
	body := `{"latitude":22.30391,"longitude":70.80216,"detected_at":"2026-12-15T10:00:00Z"}`
	if status := post(host, "player", body); status != 404 {
		t.Fatalf("host-only row: %d", status)
	}
	if status := post(first, "other", body); status != 404 {
		t.Fatalf("other user: %d", status)
	}
	if status := post(first, "player", `{"latitude":91,"longitude":70,"detected_at":"2026-12-15T10:00:00Z"}`); status != 400 {
		t.Fatalf("invalid latitude: %d", status)
	}
	if status := post(first, "player", body); status != 200 {
		t.Fatalf("save: %d", status)
	}
	if status := post(second, "player", `{"latitude":23,"longitude":72,"detected_at":"2026-12-15T10:00:00Z"}`); status != 200 {
		t.Fatalf("second participant save: %d", status)
	}
	if status := post(first, "player", `{"latitude":23,"longitude":72,"detected_at":"2026-12-15T10:00:00Z"}`); status != 200 {
		t.Fatalf("duplicate: %d", status)
	}
	if status := post(third, "player", body); status != 200 {
		t.Fatalf("offline save: %d", status)
	}
	var offlineCity, country string
	if err := db.QueryRow(`SELECT city, country FROM quiz_participant_locations WHERE user_played_quiz_id=?`, third).Scan(&offlineCity, &country); err != nil || offlineCity != "Rājkot" || country != "India" {
		t.Fatalf("offline result: %q %q %v", offlineCity, country, err)
	}
	var lat, long float64
	var city string
	if err := db.QueryRow(`SELECT latitude, longitude, city FROM quiz_participant_locations WHERE user_played_quiz_id=?`, first).Scan(&lat, &long, &city); err != nil || lat != 22.3 || long != 70.8 || city != "Rājkot" {
		t.Fatalf("saved first location: %v %v %q %v", lat, long, city, err)
	}
	var count int
	if err := db.QueryRow(`SELECT count(*) FROM quiz_participant_locations`).Scan(&count); err != nil || count != 3 {
		t.Fatalf("count %d: %v", count, err)
	}
	if _, err := db.Exec(`DELETE FROM user_played_quizzes WHERE id=?`, first); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(`SELECT count(*) FROM quiz_participant_locations`).Scan(&count); err != nil || count != 2 {
		t.Fatalf("cascade count %d: %v", count, err)
	}
}

func TestGuardLocationLookupPanic(t *testing.T) {
	city, country, err := guardLocationLookup(func() (string, string, error) {
		panic("geocoder failure")
	})
	if city != "" || country != "" || err == nil {
		t.Fatalf("panic was not reported: %q %q %v", city, country, err)
	}
}

func TestReverseOfflineLocation(t *testing.T) {
	city, country, err := reverseOfflineLocation(23.0225, 72.57139)
	if city != "Ahmedabad" || country != "India" || err != nil {
		t.Fatalf("got %q, %q: %v", city, country, err)
	}
}

func TestReverseParticipantLocation(t *testing.T) {
	city, country, err := reverseOfflineLocation(22.3, 70.8)
	if err != nil || city != "Rājkot" || country != "India" {
		t.Fatalf("unexpected result: %q %q %v", city, country, err)
	}
}
