package v1

import (
	"database/sql"
	"testing"
	"time"
)

// GitHub #418: reconnecting on the exact expiry second previously produced
// duration == 0 (bypassing duration < 0) and panicked in time.NewTicker(0).
func TestRemainingQuestionDuration(t *testing.T) {
	base := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)

	tests := []struct {
		name             string
		questionDuration int
		lastSent         sql.NullTime
		now              time.Time
		want             int
	}{
		{
			name:             "new question uses configured duration",
			questionDuration: 30,
			lastSent:         sql.NullTime{},
			now:              base,
			want:             30,
		},
		{
			name:             "new question with zero duration clamps to 1s",
			questionDuration: 0,
			lastSent:         sql.NullTime{},
			now:              base,
			want:             1,
		},
		{
			name:             "new question with negative duration clamps to 1s",
			questionDuration: -10,
			lastSent:         sql.NullTime{},
			now:              base,
			want:             1,
		},
		{
			name:             "resumed question mid-flight subtracts elapsed whole seconds",
			questionDuration: 20,
			lastSent:         sql.NullTime{Time: base, Valid: true},
			now:              base.Add(6500 * time.Millisecond),
			want:             14,
		},
		{
			name:             "resumed question on exact expiry second clamps to 1s",
			questionDuration: 10,
			lastSent:         sql.NullTime{Time: base, Valid: true},
			now:              base.Add(10 * time.Second),
			want:             1,
		},
		{
			name:             "resumed question during expiry second fraction clamps to 1s",
			questionDuration: 10,
			lastSent:         sql.NullTime{Time: base, Valid: true},
			now:              base.Add(10*time.Second + 750*time.Millisecond),
			want:             1,
		},
		{
			name:             "resumed question past expiry clamps to 1s",
			questionDuration: 10,
			lastSent:         sql.NullTime{Time: base, Valid: true},
			now:              base.Add(25 * time.Second),
			want:             1,
		},
		{
			name:             "resumed question with slight clock skew does not exceed question duration",
			questionDuration: 15,
			lastSent:         sql.NullTime{Time: base.Add(2 * time.Second), Valid: true},
			now:              base,
			want:             15,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := remainingQuestionDuration(tt.questionDuration, tt.lastSent, tt.now); got != tt.want {
				t.Fatalf("remainingQuestionDuration(%d, %+v, %v) = %d, want %d", tt.questionDuration, tt.lastSent, tt.now, got, tt.want)
			}
		})
	}
}

func TestNewQuestionTimeoutTimerDoesNotPanicOnNonPositiveDuration(t *testing.T) {
	for _, duration := range []int{-5, 0, 1, 10} {
		timer := newQuestionTimeoutTimer(duration)
		if timer == nil {
			t.Fatalf("newQuestionTimeoutTimer(%d) returned nil", duration)
		}
		timer.Stop()
	}
}
