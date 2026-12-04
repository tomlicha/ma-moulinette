-- Dernier examen d'un retrait en attente (secondes epoch ; 0 : jamais) : le passage de nuit n'en prend qu'une poignée,
-- les moins récemment examinés d'abord, pour qu'un signalement qui attend n'en bloque pas d'autres.
ALTER TABLE strava_revocations ADD COLUMN checked_at INTEGER NOT NULL DEFAULT 0;
