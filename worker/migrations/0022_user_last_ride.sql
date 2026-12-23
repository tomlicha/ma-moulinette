-- Dernière sortie de chaque compte (src/server/last-ride.ts) : son fichier FIT, pour le retrouver après un export raté.
CREATE TABLE IF NOT EXISTS user_last_ride (
  user_id     TEXT    PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  start_ms    INTEGER NOT NULL,
  end_ms      INTEGER NOT NULL,
  timer_s     INTEGER NOT NULL,
  name        TEXT    NOT NULL,
  description TEXT    NOT NULL,
  sport       TEXT,
  fit         BLOB    NOT NULL
);
