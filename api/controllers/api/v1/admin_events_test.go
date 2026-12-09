package v1

import (
	"sync"
	"testing"
	"time"

	"github.com/Improwised/jovvix/api/constants"
	"github.com/Improwised/jovvix/api/models"
)

// received reads one value without blocking; ok is false when nothing is waiting.
func received(ch chan bool) (value, ok bool) {
	select {
	case value = <-ch:
		return value, true
	default:
		return false, false
	}
}

// The host's socket reader must never block on a control message nobody is waiting for
// (GitHub #39): a double Skip, repeated scoreboard shortcuts, or a malformed pause.
func TestDispatchAdminEventNeverBlocksTheReader(t *testing.T) {
	next, skip, skipTimer, pause := newAdminEventChan(), newAdminEventChan(), newAdminEventChan(), newAdminEventChan()
	messages := []QuizReceiveResponse{
		{Event: constants.EventForceSkip},
		{Event: constants.EventForceSkip}, // the second click of a double click
		{Event: constants.EventSkipAsked},
		{Event: constants.EventSkipTimer},
		{Event: constants.EventSkipTimer},
		{Event: constants.EventPauseQuiz, Data: true},
		{Event: constants.EventPauseQuiz, Data: "yes"}, // used to panic
		{Event: constants.EventNextQuestionAsked},
		{Event: constants.EventNextQuestionAsked},
	}

	done := make(chan struct{})
	go func() {
		defer close(done)
		for _, m := range messages {
			dispatchAdminEvent(m, false, next, skip, skipTimer, pause)
		}
	}()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("dispatchAdminEvent blocked with no handler receiving")
	}

	// The first event of each kind waits for a handler that was busy.
	if v, ok := received(skip); !ok || !v {
		t.Fatalf("want the first (force) skip kept, got %v, %v", v, ok)
	}
	if v, ok := received(pause); !ok || !v {
		t.Fatalf("want the pause kept, got %v, %v", v, ok)
	}
	if _, ok := received(skipTimer); !ok {
		t.Fatal("want the skip_timer kept")
	}
	if _, ok := received(next); !ok {
		t.Fatal("want the next_question kept")
	}

	// Solo sessions ignore host pacing.
	dispatchAdminEvent(QuizReceiveResponse{Event: constants.EventForceSkip}, true, next, skip, skipTimer, pause)
	if len(skip) != 0 {
		t.Fatal("solo session accepted a skip")
	}
}

// Pause and resume set a state: the newest one wins while the scoreboard handler is busy.
func TestDispatchAdminEventKeepsNewestPause(t *testing.T) {
	next, skip, skipTimer, pause := newAdminEventChan(), newAdminEventChan(), newAdminEventChan(), newAdminEventChan()
	for _, isPause := range []bool{true, false, true, false} {
		dispatchAdminEvent(QuizReceiveResponse{Event: constants.EventPauseQuiz, Data: isPause}, false, next, skip, skipTimer, pause)
	}
	if v, ok := received(pause); !ok || v {
		t.Fatalf("pause, resume, pause, resume: want resume (false) kept, got %v, %v", v, ok)
	}
}

// A skip_timer or pause left from an earlier phase must not end or pause the next scoreboard.
// Without the drain, the stale skip ends the scoreboard at once, or the stale pause reaches
// shareEvenWithUser with a nil controller and panics.
func TestHandleSkipTimerDropsStaleEvents(t *testing.T) {
	skipTimer, pause := newAdminEventChan(), newAdminEventChan()
	for _, ch := range []chan bool{skipTimer, pause} {
		select {
		case ch <- true:
		default:
			t.Fatal("host control channels must hold one event")
		}
	}
	var wg sync.WaitGroup
	wg.Add(1)
	start := time.Now()
	handleSkipTimer(nil, nil, &wg, nil, models.ActiveQuiz{}, skipTimer, pause, 1, nil, make(chan struct{}))
	if d := time.Since(start); d < 900*time.Millisecond {
		t.Fatalf("scoreboard ended after %v: a stale skip_timer was honoured", d)
	}
}

// GitHub #417: sending pause twice while already paused must be a no-op
// rather than calling Timer.Stop() again and deadlocking on <-isTimeout.C.
func TestWaitSkipTimerDoublePauseDoesNotDeadlock(t *testing.T) {
	skipTimer := newAdminEventChan()
	// Unbuffered so each send proves waitSkipTimer received the previous pause
	// and looped back to select without deadlocking.
	pause := make(chan bool)
	disconnected := make(chan struct{})
	events := make(chan string, 4)

	done := make(chan struct{})
	go func() {
		defer close(done)
		waitSkipTimer(time.NewTimer(5*time.Second), 5*time.Second, skipTimer, pause, disconnected, func(event string) {
			events <- event
		})
	}()

	pause <- true
	select {
	case ev := <-events:
		if ev != constants.EventPauseQuiz {
			t.Fatalf("first event = %q, want %q", ev, constants.EventPauseQuiz)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for first pause notification")
	}

	// Send two more pauses while already paused; both must be received without
	// blocking or emitting duplicate notifications.
	for range 2 {
		select {
		case pause <- true:
		case <-time.After(time.Second):
			t.Fatal("waitSkipTimer deadlocked after receiving a duplicate pause")
		}
	}

	skipTimer <- true
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("waitSkipTimer did not exit on skip after duplicate pause")
	}

	select {
	case ev := <-events:
		t.Fatalf("unexpected duplicate event %q on repeated pause", ev)
	default:
	}
}

// GitHub #417: pausing after the scoreboard deadline has passed must exit
// cleanly without deadlocking or emitting a phantom pause notification.
func TestWaitSkipTimerPauseAfterExpiryExitsCleanly(t *testing.T) {
	for range 50 {
		skipTimer := newAdminEventChan()
		pause := make(chan bool, 1)
		pause <- true
		disconnected := make(chan struct{})

		timer := time.NewTimer(time.Nanosecond)
		time.Sleep(time.Millisecond)

		done := make(chan struct{})
		go func() {
			defer close(done)
			waitSkipTimer(timer, time.Nanosecond, skipTimer, pause, disconnected, func(event string) {
				t.Errorf("unexpected %q notification after timer already expired", event)
			})
		}()

		select {
		case <-done:
		case <-time.After(time.Second):
			t.Fatal("waitSkipTimer deadlocked when pause arrived after expiry")
		}
	}
}

// GitHub #417: when Timer.Stop returns false, waitSkipTimer must never block
// trying to drain <-isTimeout.C (which deadlocks forever in Go 1.23+).
func TestWaitSkipTimerStopReturningFalseDoesNotDeadlock(t *testing.T) {
	skipTimer := newAdminEventChan()
	pause := make(chan bool, 1)
	pause <- true
	disconnected := make(chan struct{})

	timer := time.NewTimer(time.Hour)
	timer.Stop()

	done := make(chan struct{})
	go func() {
		defer close(done)
		waitSkipTimer(timer, time.Hour, skipTimer, pause, disconnected, func(event string) {
			t.Errorf("unexpected %q notification when timer was already stopped", event)
		})
	}()

	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("waitSkipTimer deadlocked when Timer.Stop returned false")
	}
}

func TestWaitSkipTimerPauseAndResumePreservesRemainingTime(t *testing.T) {
	skipTimer, pause := newAdminEventChan(), newAdminEventChan()
	disconnected := make(chan struct{})
	events := make(chan string, 4)

	done := make(chan struct{})
	go func() {
		defer close(done)
		waitSkipTimer(time.NewTimer(200*time.Millisecond), 200*time.Millisecond, skipTimer, pause, disconnected, func(event string) {
			events <- event
		})
	}()

	time.Sleep(20 * time.Millisecond)
	pause <- true
	select {
	case ev := <-events:
		if ev != constants.EventPauseQuiz {
			t.Fatalf("got %q, want %q", ev, constants.EventPauseQuiz)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for pause event")
	}

	// Hold paused longer than the original duration; the timer must stay paused.
	select {
	case <-done:
		t.Fatal("waitSkipTimer finished while paused")
	case <-time.After(240 * time.Millisecond):
	}

	resumedAt := time.Now()
	pause <- false
	select {
	case ev := <-events:
		if ev != constants.EventResumeQuiz {
			t.Fatalf("got %q, want %q", ev, constants.EventResumeQuiz)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for resume event")
	}

	select {
	case <-done:
		if elapsed := time.Since(resumedAt); elapsed < 80*time.Millisecond {
			t.Fatalf("waitSkipTimer finished too early after resume (%v), remaining time was not preserved", elapsed)
		}
	case <-time.After(time.Second):
		t.Fatal("waitSkipTimer did not finish after resume")
	}
}

func TestWaitSkipTimerDisconnectWhilePausedExits(t *testing.T) {
	skipTimer, pause := newAdminEventChan(), newAdminEventChan()
	disconnected := make(chan struct{})
	paused := make(chan struct{}, 1)

	done := make(chan struct{})
	go func() {
		defer close(done)
		waitSkipTimer(time.NewTimer(5*time.Second), 5*time.Second, skipTimer, pause, disconnected, func(event string) {
			if event == constants.EventPauseQuiz {
				paused <- struct{}{}
			}
		})
	}()

	pause <- true
	select {
	case <-paused:
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for pause")
	}

	close(disconnected)
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("waitSkipTimer did not exit when host disconnected while paused")
	}
}
