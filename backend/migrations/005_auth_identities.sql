-- Some development databases already created these tables in 001.
-- Allow accounts with a provider identity and no local password.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS auth_identities (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider = 'google'),
  provider_subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_subject),
  UNIQUE (user_id, provider)
);

CREATE TABLE IF NOT EXISTS google_auth_challenges (
  session_id text NOT NULL REFERENCES user_sessions(sid) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('login', 'link')),
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (session_id, purpose)
);
