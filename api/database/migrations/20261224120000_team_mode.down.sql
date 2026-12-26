-- +migrate Down
ALTER TABLE user_played_quizzes DROP COLUMN team;
ALTER TABLE active_quizzes DROP COLUMN team_count;
