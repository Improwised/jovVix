-- +migrate Down notransaction
DROP INDEX CONCURRENTLY IF EXISTS user_played_quizzes_created_at_player_idx;
