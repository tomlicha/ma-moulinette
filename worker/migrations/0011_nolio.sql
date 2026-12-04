-- Jetons OAuth Nolio chiffrés avec une clé maître Worker (jamais stockée dans D1).
CREATE TABLE IF NOT EXISTS user_nolio (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  encrypted_credentials TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Sorties déjà déposées : Nolio n'écarte pas les doublons, c'est à nous de ne pas renvoyer le même fichier.
CREATE TABLE IF NOT EXISTS nolio_uploads (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  external_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, external_id)
);
