-- Access tokens carry the token_version of the account they were issued
-- for, and the API rejects a token whose version no longer matches.
-- Changing the password or the email address increments the version, which
-- signs out every other session of that account. Existing rows start at 1.
ALTER TABLE users
    ADD COLUMN token_version integer NOT NULL DEFAULT 1
        CONSTRAINT users_token_version_positive CHECK (token_version >= 1);
