-- Carnet des sorties (src/server/rides.ts, docs/design/carnet.md) : une ligne par sortie, `body` : son résumé en JSON.
-- `updated_at` : dernière écriture (ms, horloge de l'appareil), la plus récente gagne. `rev` : révision du compte.
-- `start_ms` : départ de la sortie, pour les classer plus tard.
CREATE TABLE IF NOT EXISTS user_rides (
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id         TEXT    NOT NULL,
  start_ms   INTEGER NOT NULL,
  body       TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  rev        INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS user_rides_rev ON user_rides (user_id, rev);
