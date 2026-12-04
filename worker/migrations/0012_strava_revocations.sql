-- Retrait de l'accès signalé par Strava (src/server/strava-revocation.ts) : le compte est effacé après un délai de
-- grâce, sauf reconnexion. Une ligne par compte concerné ; `reported_at` : secondes epoch du premier signalement.
CREATE TABLE IF NOT EXISTS strava_revocations (
  user_id     TEXT    PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  reported_at INTEGER NOT NULL
);

-- Minimisation : le nom complet de l'athlète Strava ne sert qu'à proposer un nom à la création du compte ; il n'est
-- plus gardé avec les jetons.
UPDATE user_strava_tokens SET body = json_remove(body, '$.athlete', '$.firstname', '$.lastname');
