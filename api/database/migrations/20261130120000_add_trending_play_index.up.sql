-- +migrate Up notransaction
CREATE INDEX CONCURRENTLY IF NOT EXISTS user_played_quizzes_created_at_player_idx
ON user_played_quizzes (created_at)
WHERE is_host = false;
