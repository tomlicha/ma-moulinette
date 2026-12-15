-- Fluidité de la vue 3D (src/infra/telemetry/perf.ts) : un résumé par fenêtre de sortie, avec l'identifiant d'installation.
-- Purgée au bout de 90 jours par le cron de nuit. Les colonnes sont celles que l'on interroge ; `body` garde le rapport entier.
CREATE TABLE IF NOT EXISTS ride_perf (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at INTEGER NOT NULL,
  install     TEXT    NOT NULL,
  course      TEXT    NOT NULL,
  backend     TEXT    NOT NULL,
  quality     TEXT    NOT NULL,
  christmas   INTEGER NOT NULL,
  seconds     INTEGER NOT NULL,
  frame_p50   REAL    NOT NULL,
  frame_p95   REAL    NOT NULL,
  frame_max   REAL    NOT NULL,
  slow_share  REAL    NOT NULL,
  draw_calls  INTEGER NOT NULL,
  res_min     REAL    NOT NULL,
  res_changes INTEGER NOT NULL,
  body        TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ride_perf_received ON ride_perf (received_at);
CREATE INDEX IF NOT EXISTS ride_perf_course ON ride_perf (course, received_at);
