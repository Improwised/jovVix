package v1

import (
	"context"
	"database/sql"
	"encoding/json"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
	jvredis "github.com/Improwised/jovvix/api/pkg/redis"
	"github.com/doug-martin/goqu/v9"
	_ "github.com/doug-martin/goqu/v9/dialect/sqlite3"
	"github.com/fasthttp/websocket"
	fws "github.com/gofiber/contrib/websocket"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	_ "github.com/mattn/go-sqlite3"
	goredis "github.com/redis/go-redis/v9"
	"go.uber.org/zap"
)

func TestBuildLobbyParticipantsPutsViewerFirstAndHidesAccounts(t *testing.T) {
	roster := []UserInfo{
		{UserId: "a", UserName: "Asha", Avatar: "a.png", IsAlive: true},
		{UserId: "b", UserName: "Bala", IsAlive: true},
		{UserId: "c", UserName: "Gone", IsAlive: false},
		{UserId: "host", UserName: "Stale host entry", IsAlive: true},
	}
	got := buildLobbyParticipants(roster, "b", "host", "", 0)
	if got.Count != 2 || len(got.Players) != 2 {
		t.Fatalf("want the two connected players, got %+v", got)
	}
	if got.Players[0] != (LobbyParticipant{Name: "Bala", Me: true}) || got.Players[1] != (LobbyParticipant{Name: "Asha"}) {
		t.Fatalf("viewer must come first, then the others: %+v", got.Players)
	}
	raw, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	for _, private := range []string{"UserId", "a.png", `"a"`, "host"} {
		if strings.Contains(string(raw), private) {
			t.Fatalf("roster for players leaks %q: %s", private, raw)
		}
	}
}

func TestBuildLobbyParticipantsListsPlayingHostAndCapsNames(t *testing.T) {
	roster := []UserInfo{{UserId: "host", UserName: "Old name", IsAlive: true}}
	for _, id := range []string{"a", "b", "c", "d"} {
		roster = append(roster, UserInfo{UserId: id, UserName: "P-" + id, IsAlive: true})
	}
	got := buildLobbyParticipants(roster, "c", " host ", "Quiz Master", 3)
	if got.Count != 5 {
		t.Fatalf("count must cover the whole room, got %d", got.Count)
	}
	want := []LobbyParticipant{{Name: "P-c", Me: true}, {Name: "Quiz Master", Host: true}, {Name: "P-a"}}
	if len(got.Players) != len(want) {
		t.Fatalf("want %d names, got %+v", len(want), got.Players)
	}
	for i := range want {
		if got.Players[i] != want[i] {
			t.Fatalf("player %d: want %+v, got %+v", i, want[i], got.Players[i])
		}
	}
	if empty := buildLobbyParticipants(nil, "c", "host", "", 3); empty.Count != 0 || len(empty.Players) != 0 {
		t.Fatalf("an empty roster must stay empty: %+v", empty)
	}
}

type rosterMessage struct {
	Data struct {
		Event string `json:"event"`
		Data  struct {
			Component string            `json:"component"`
			Data      LobbyParticipants `json:"data"`
		} `json:"data"`
	} `json:"data"`
}

// Two players wait in the same lobby: each sees the other arrive and leave, and sees
// the host once the host joins in. Needs a Redis on 127.0.0.1:6379; skipped without one.
func TestPlayersSeeEachOtherInTheLobby(t *testing.T) {
	rc := goredis.NewClient(&goredis.Options{Addr: "127.0.0.1:6379", MaxRetries: -1, DialTimeout: 200 * time.Millisecond})
	defer rc.Close()
	if err := rc.Ping(context.Background()).Err(); err != nil {
		t.Skip("no Redis on 127.0.0.1:6379")
	}

	db, err := sql.Open("sqlite3", "file:playerroster?mode=memory&cache=shared")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	sessionID := uuid.NewString()
	defer rc.Del(context.Background(), sessionID)
	for _, stmt := range []string{
		`CREATE TABLE active_quizzes(id text, invitation_code integer, title text, quiz_id text,
			admin_id text, activated_to timestamp, activated_from timestamp, is_active boolean, quiz_analysis text,
			created_at timestamp DEFAULT CURRENT_TIMESTAMP, updated_at timestamp DEFAULT CURRENT_TIMESTAMP,
			current_question text, is_question_active boolean, question_delivery_time timestamp, room_id text,
			is_solo boolean DEFAULT false, quiz_version text DEFAULT '', solo_completed boolean DEFAULT false)`,
		`CREATE TABLE users(id text, first_name text)`,
		`CREATE TABLE user_played_quizzes(id text, user_id text, active_quiz_id text, is_host boolean, player_name text)`,
		`INSERT INTO users(id, first_name) VALUES ('host','Hari'),('p1','Asha'),('p2','Bala')`,
	} {
		if _, err = db.Exec(stmt); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = db.Exec(`INSERT INTO active_quizzes(id, invitation_code, title, quiz_id, admin_id, is_active)
		VALUES (?, 654321, 'q', ?, 'host', true)`, sessionID, uuid.NewString()); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"p1", "p2"} {
		if _, err = db.Exec(`INSERT INTO user_played_quizzes(id, user_id, active_quiz_id, is_host, player_name) VALUES (?, ?, ?, false, ?)`,
			uuid.NewString(), p, sessionID, "Quiz-"+p); err != nil {
			t.Fatal(err)
		}
	}
	gdb := goqu.New("sqlite3", db)
	qc := &quizSocketController{
		db:                  gdb,
		activeQuizModel:     models.InitActiveQuizModel(gdb, zap.NewNop()),
		userPlayedQuizModel: models.InitUserPlayedQuizModel(gdb),
		logger:              zap.NewNop(),
		redis:               &jvredis.RedisPubSub{PubSubModel: &jvredis.PubSubModel{Ctx: context.Background(), Client: *rc}},
	}

	app := fiber.New(fiber.Config{DisableStartupMessage: true})
	app.Get("/join/:uid", func(c *fiber.Ctx) error {
		uid := c.Params("uid")
		c.Locals(constants.ContextUid, uid)
		c.Locals(constants.ContextUser, models.User{ID: uid, FirstName: uid})
		c.Locals(constants.QuizSessionInvitationCode, "654321")
		return c.Next()
	}, fws.New(qc.Join))
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go func() { _ = app.Listener(ln) }()
	defer func() { _ = app.Shutdown() }()

	dial := func(uid string) *websocket.Conn {
		t.Helper()
		cl, _, err := websocket.DefaultDialer.Dial("ws://"+ln.Addr().String()+"/join/"+uid, nil)
		if err != nil {
			t.Fatal(err)
		}
		return cl
	}
	// nextRoster reads until the next participants message and returns it.
	nextRoster := func(cl *websocket.Conn) LobbyParticipants {
		t.Helper()
		for {
			_ = cl.SetReadDeadline(time.Now().Add(3 * time.Second))
			_, raw, err := cl.ReadMessage()
			if err != nil {
				t.Fatalf("no participants message: %v", err)
			}
			var msg rosterMessage
			if json.Unmarshal(raw, &msg) == nil && msg.Data.Event == constants.EventParticipants {
				if msg.Data.Data.Component != constants.Waiting {
					t.Fatalf("participants must belong to the waiting screen: %s", raw)
				}
				if strings.Contains(string(raw), "UserId") || strings.Contains(string(raw), `"p1"`) || strings.Contains(string(raw), `"p2"`) {
					t.Fatalf("participants message leaks account ids: %s", raw)
				}
				return msg.Data.Data.Data
			}
		}
	}
	names := func(r LobbyParticipants) string {
		out := make([]string, 0, len(r.Players))
		for _, p := range r.Players {
			name := p.Name
			if p.Me {
				name += "(me)"
			}
			if p.Host {
				name += "(host)"
			}
			out = append(out, name)
		}
		return strings.Join(out, ",")
	}
	expect := func(cl *websocket.Conn, count int, want string) {
		t.Helper()
		got := nextRoster(cl)
		if got.Count != count || names(got) != want {
			t.Fatalf("want %d [%s], got %d [%s]", count, want, got.Count, names(got))
		}
	}

	first := dial("p1")
	defer first.Close()
	expect(first, 1, "Quiz-p1(me)")

	second := dial("p2")
	expect(second, 2, "Quiz-p2(me),Quiz-p1")
	expect(first, 2, "Quiz-p1(me),Quiz-p2")

	// The host joins in: a participant row plus the refresh signal.
	if _, err = db.Exec(`INSERT INTO user_played_quizzes(id, user_id, active_quiz_id, is_host, player_name) VALUES (?, 'host', ?, false, 'Host H')`,
		uuid.NewString(), sessionID); err != nil {
		t.Fatal(err)
	}
	qc.publishParticipantsChanged(sessionID)
	expect(first, 3, "Quiz-p1(me),Host H(host),Quiz-p2")
	expect(second, 3, "Quiz-p2(me),Host H(host),Quiz-p1")

	// The second player leaves: the first one is told.
	second.Close()
	expect(first, 2, "Quiz-p1(me),Host H(host)")

	// Once the quiz is under way, roster changes no longer reach players.
	started, _ := json.Marshal(map[string]any{"event": constants.EventSendQuestion, "response": map[string]any{"component": constants.Question}})
	if err = rc.Publish(context.Background(), sessionID, started).Err(); err != nil {
		t.Fatal(err)
	}
	time.Sleep(100 * time.Millisecond)
	qc.publishParticipantsChanged(sessionID)
	for {
		_ = first.SetReadDeadline(time.Now().Add(400 * time.Millisecond))
		_, raw, err := first.ReadMessage()
		if err != nil {
			break
		}
		var msg rosterMessage
		if json.Unmarshal(raw, &msg) == nil && msg.Data.Event == constants.EventParticipants {
			t.Fatalf("roster sent after the quiz started: %s", raw)
		}
	}
}
