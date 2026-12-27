-- Le classement des 24 h (worker/segment-store.ts) ne lit que les efforts récents du segment, pas tout son historique.
CREATE INDEX IF NOT EXISTS segment_efforts_day ON segment_efforts (segment_id, at_ms);
