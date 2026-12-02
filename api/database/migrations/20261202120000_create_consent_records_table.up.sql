-- +migrate Up
CREATE TABLE IF NOT EXISTS consent_records (
    id             char(20) PRIMARY KEY,
    user_id        char(20) NOT NULL,
    purpose        text NOT NULL DEFAULT 'terms_and_privacy',
    policy_version text NOT NULL,
    action         text NOT NULL CHECK (action IN ('given','withdrawn')),
    channel        text NOT NULL CHECK (channel IN ('signup','gate','join','settings')),
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS consent_records_user_idx
    ON consent_records (user_id, purpose, created_at DESC);
