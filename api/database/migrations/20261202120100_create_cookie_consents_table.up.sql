-- +migrate Up
-- Log of cookie pop-up choices. One row per saved choice (append only).
-- anon_id identifies the browser (from the HttpOnly jovvix_consent_id cookie,
-- never from the readable jovvix_consent cookie, which page scripts can change);
-- user_id is filled in after the visitor signs in or joins as a guest.
CREATE TABLE IF NOT EXISTS cookie_consents (
    id             char(20) PRIMARY KEY,
    anon_id        uuid NOT NULL,
    user_id        char(20),
    categories     jsonb NOT NULL,
    policy_version text NOT NULL,
    action         text NOT NULL CHECK (action IN ('given','withdrawn')),
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS cookie_consents_anon_idx
    ON cookie_consents (anon_id, created_at DESC);

CREATE INDEX IF NOT EXISTS cookie_consents_user_idx
    ON cookie_consents (user_id);
