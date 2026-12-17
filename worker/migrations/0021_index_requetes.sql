-- Index couvrants pour deux requêtes lancées à chaque appel : elles ne lisent plus les lignes entières.
-- `countLive` (src/server/sync.ts) compte les éléments non supprimés d'un compte sans relire leurs `body` JSON.
CREATE INDEX IF NOT EXISTS user_items_live ON user_items (user_id) WHERE body IS NOT NULL;
-- La liste des pièces offertes (worker/account-store.ts) parcourait toute la table `users` à chaque requête connectée.
CREATE INDEX IF NOT EXISTS users_meet_pieces ON users (id, meet_pieces) WHERE meet_pieces != '';
