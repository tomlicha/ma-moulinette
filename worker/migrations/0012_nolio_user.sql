-- Identifiant du cycliste chez Nolio : leur notification `access.ended` (effacer ses données) ne connaît que lui.
-- Migration à part : la 0011 est déjà passée sur la base des aperçus.
ALTER TABLE user_nolio ADD COLUMN nolio_user_id TEXT;
CREATE INDEX IF NOT EXISTS user_nolio_by_nolio_user ON user_nolio (nolio_user_id);
