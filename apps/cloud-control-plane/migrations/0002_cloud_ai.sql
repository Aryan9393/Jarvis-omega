-- OAuth sign-in transactions are single-use and bound to an existing JARVIS session.
CREATE TABLE IF NOT EXISTS ai_oauth_transactions (
  state_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  verifier_enc TEXT NOT NULL,
  nonce TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_oauth_expires ON ai_oauth_transactions(expires_at);

-- Credentials are encrypted with the existing MASTER_KEY, never sent to browsers or agents.
CREATE TABLE IF NOT EXISTS ai_oauth_connections (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT,
  granted_scopes TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  connected_at INTEGER NOT NULL
);
