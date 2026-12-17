-- Pièces du vestiaire réservées à un compte (ids séparés par des virgules), en plus de celles que gagnent les défis.
-- Pour en donner une autre : UPDATE users SET pieces = 'combinaison-france' WHERE id = '…';
ALTER TABLE users ADD COLUMN pieces TEXT NOT NULL DEFAULT '';
UPDATE users SET pieces = 'combinaison-france' WHERE id IN ('d09b3a41-f775-4530-94be-19fada514ac9', 'f5cec761-1492-4aed-bddd-43b381edc15d');
