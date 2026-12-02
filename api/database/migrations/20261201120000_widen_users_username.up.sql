-- +migrate Up

ALTER TABLE users
ALTER COLUMN username TYPE VARCHAR(32);
