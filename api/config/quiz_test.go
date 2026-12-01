package config

import (
	"os"
	"testing"
)

// A docker-compose install never set MAX_QUIZ_FILE_SIZE, so the CSV size limit was 0 (#406).
func TestQuizFileSizeDefaultsWhenUnset(t *testing.T) {
	t.Setenv("MAX_QUIZ_FILE_SIZE", "") // restores the old value after the test
	if err := os.Unsetenv("MAX_QUIZ_FILE_SIZE"); err != nil {
		t.Fatal(err)
	}
	t.Setenv("MIGRATION_DIR", "migrations") // required by GetConfig
	t.Setenv("DB_DIALECT", "sqlite3")
	t.Chdir(t.TempDir()) // no .env for GetConfig to load

	if got := GetConfig().Quiz.FileSize; got != 3145728 {
		t.Fatalf("Quiz.FileSize = %d with MAX_QUIZ_FILE_SIZE unset, want 3145728", got)
	}
}
