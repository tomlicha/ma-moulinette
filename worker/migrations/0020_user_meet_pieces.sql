-- Pièces qu'un compte offre à qui roule en groupe avec lui (ids séparés par des virgules).
-- Pour en donner une autre : UPDATE users SET meet_pieces = 'tenue-vert-blanc' WHERE id = '…';
ALTER TABLE users ADD COLUMN meet_pieces TEXT NOT NULL DEFAULT '';
UPDATE users SET meet_pieces = 'tenue-vert-blanc' WHERE id = 'e94783bb-2f96-4166-bc59-3967bd0f2c0a';
