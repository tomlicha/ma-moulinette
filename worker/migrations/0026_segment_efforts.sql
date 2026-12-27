-- Temps sur les segments (src/server/segments.ts, docs/design/segments.md) : une ligne par segment bouclé. `splits` : le
-- temps à chaque passage, en JSON, pour comparer au même endroit. `at_ms` : l'arrivée, à l'horloge du serveur.
CREATE TABLE IF NOT EXISTS segment_efforts (
  user_id     TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id          TEXT    NOT NULL,
  segment_id  TEXT    NOT NULL,
  ride_id     TEXT,
  at_ms       INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  splits      TEXT    NOT NULL,
  avg_power_w INTEGER NOT NULL,
  mass_kg     REAL    NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS segment_efforts_best ON segment_efforts (segment_id, duration_ms);
CREATE INDEX IF NOT EXISTS segment_efforts_recent ON segment_efforts (at_ms);
