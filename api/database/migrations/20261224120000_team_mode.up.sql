-- +migrate Up
ALTER TABLE active_quizzes ADD COLUMN team_count smallint NOT NULL DEFAULT 0 CHECK (team_count = 0 OR team_count BETWEEN 2 AND 8);
ALTER TABLE user_played_quizzes ADD COLUMN team smallint;
