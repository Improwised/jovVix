-- +migrate Down

-- +migrate StatementBegin
DO $$
BEGIN
    LOCK TABLE users IN ACCESS EXCLUSIVE MODE;

    IF EXISTS (SELECT 1 FROM users WHERE char_length(username) > 12) THEN
        RAISE EXCEPTION 'Cannot restore the 12-character username limit while longer usernames exist';
    END IF;

    ALTER TABLE users ALTER COLUMN username TYPE VARCHAR(12);
END;
$$;
-- +migrate StatementEnd
