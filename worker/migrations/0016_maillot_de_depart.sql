-- Une seule fois : le coureur « Marie C » (nom affiché tiré de Strava, avec ou sans point) porte d'office le maillot
-- vert et blanc. Son vestiaire reste le sien : il peut ensuite en changer, rien ne le remet.
-- La nouvelle révision du compte fait descendre la tenue sur ses appareils à la prochaine synchronisation.

-- Vestiaire déjà gardé avec le compte : seul le maillot du vélo change.
UPDATE user_items
SET body = json_set(body, '$.outfit.jersey', 'tenue-vert-blanc'),
    updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000,
    rev = (SELECT MAX(m.rev) + 1 FROM user_items m WHERE m.user_id = user_items.user_id)
WHERE kind = 'setting' AND id = 'wardrobe' AND body IS NOT NULL
  AND user_id IN (SELECT id FROM users WHERE rtrim(lower(display_name), '.') = 'marie c');

-- Aucun vestiaire encore (ou effacé) : on le crée avec ce seul maillot.
INSERT INTO user_items (user_id, kind, id, body, updated_at, rev)
SELECT u.id, 'setting', 'wardrobe', '{"choices":{},"outfit":{"jersey":"tenue-vert-blanc"}}',
       CAST(strftime('%s', 'now') AS INTEGER) * 1000,
       (SELECT COALESCE(MAX(m.rev), 0) + 1 FROM user_items m WHERE m.user_id = u.id)
FROM users u
WHERE rtrim(lower(u.display_name), '.') = 'marie c'
  AND NOT EXISTS (SELECT 1 FROM user_items i WHERE i.user_id = u.id AND i.kind = 'setting' AND i.id = 'wardrobe' AND i.body IS NOT NULL)
ON CONFLICT (user_id, kind, id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at, rev = excluded.rev;
