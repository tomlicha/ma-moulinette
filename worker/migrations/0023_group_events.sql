-- Rendez-vous de groupe (src/server/events.ts, docs/superpowers/specs/2026-12-23-calendrier-design.md) : une séance programmée
-- à une heure dite, et ceux qui s'y sont inscrits. `workout` : la séance en JSON ; `start_at`, `created_at`, `cancelled_at`,
-- `joined_at` en ms UTC. Tout part avec le compte du créateur (ou de l'inscrit).
CREATE TABLE IF NOT EXISTS events (
  id          TEXT    PRIMARY KEY,
  creator_id  TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  workout     TEXT    NOT NULL,
  course_id   TEXT    NOT NULL,
  start_at    INTEGER NOT NULL,
  duration_s  INTEGER NOT NULL,
  visibility  TEXT    NOT NULL,
  ftp_w       REAL    NOT NULL,
  mass_kg     REAL    NOT NULL,
  created_at  INTEGER NOT NULL,
  cancelled_at INTEGER
);
CREATE INDEX IF NOT EXISTS events_start ON events (start_at);
CREATE INDEX IF NOT EXISTS events_creator ON events (creator_id, start_at);

CREATE TABLE IF NOT EXISTS event_riders (
  event_id  TEXT    NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id   TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS event_riders_user ON event_riders (user_id);
