-- Statut « dev » d'un compte : il garde en ligne les outils d'essai (trainer simulé, tapis simulé).
-- Pour en donner un autre : UPDATE users SET dev = 1 WHERE id = '…';
ALTER TABLE users ADD COLUMN dev INTEGER NOT NULL DEFAULT 0;
UPDATE users SET dev = 1 WHERE id IN ('d09b3a41-f775-4530-94be-19fada514ac9', '3e5f8643-55f7-48da-9aee-e76c48dd2651');
