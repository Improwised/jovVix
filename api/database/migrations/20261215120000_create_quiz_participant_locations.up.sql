-- +migrate Up
CREATE TABLE quiz_participant_locations (
    user_played_quiz_id uuid PRIMARY KEY REFERENCES user_played_quizzes(id) ON DELETE CASCADE,
    latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    detected_at timestamptz NOT NULL,
    city text,
    country text
);
