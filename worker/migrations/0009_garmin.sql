-- Connexion Garmin Connect (Training API) : jetons OAuth chiffrés avec une clé maître Worker (jamais stockée dans D1).
-- `garmin_user_id` : identifiant de l'utilisateur chez Garmin ; ses webhooks (désinscription, permissions) ne connaissent que lui.
CREATE TABLE IF NOT EXISTS user_garmin (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  garmin_user_id TEXT NOT NULL,
  encrypted_tokens TEXT NOT NULL,
  -- Permissions accordées par le cycliste chez Garmin, en JSON (liste de textes).
  permissions TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS user_garmin_by_garmin_user ON user_garmin (garmin_user_id);
