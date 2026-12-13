-- Personnage proposé d'après le sexe du profil Strava (docs/superpowers/specs/2026-12-13-avatar-femme-design.md) :
-- NULL = jamais demandé, 'f' = proposer le personnage féminin, 'none' = rien à proposer ou déjà répondu.
-- Le sexe lui-même n'est pas gardé. La colonne part avec le compte (ligne de `users`).
ALTER TABLE users ADD COLUMN figure_hint TEXT;
