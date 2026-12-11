# Avatar : chaussures, mains, tête, casque, lunettes vers la photo de référence

## Intention
Tom veut un cycliste au réalisme de sa photo de référence (capture d'un jeu de vélo connu). On reprend le niveau de réalisme, pas le look : ni logo, ni tenue, ni vélo de marque. Le travail du 10/12 (essais sur le générateur, humain MakeHuman) est abandonné ; on repart du modèle du jeu.

## Périmètre de ce lot
Chaussures de vélo, mains (gants), tête (visage), casque, lunettes. Hors lot : posture, silhouette du corps, tissus du maillot et du cuissard.

## Approches
- **A, retenue :** refaire chaque pièce dans le générateur actuel (`tools/assets/avatar.ts`, `head.ts`), d'après un vrai produit, comme les chaussures de course (PR #162) ; détails fins (barbe, verres miroir, grain) calculés au rendu, sans texture. Garde les couleurs réglables (zones `REGION`) et un poids faible.
- B : textures peintes (UV, images) : plus riche sur le visage et les gants, mais toute la chaîne de fabrication à revoir, du poids, des couleurs réglables perdues.
- C : modèles importés pour casque, lunettes, chaussures : licences incertaines, style hétérogène, ne règle ni les mains ni la tête.

## Cibles par pièce
- **Chaussures :** chaussure de route à semelle carbone fine, tige basse, molette de serrage et bride, cale sous la semelle.
- **Mains :** gant court, doigts séparés refermés autour de la cocotte, pouce dessous, dos du gant ajouré.
- **Tête :** visage plus anguleux (mâchoire, pommettes), oreilles lisibles, barbe de quelques jours, peau moins uniforme.
- **Casque :** coque aéro lisse et basse qui épouse le crâne, peu d'aérations.
- **Lunettes :** écran enveloppant d'une pièce, monture fine sur le haut, verres miroir dorés.

## Méthode
Une pièce à la fois, dans l'ordre chaussures, mains, tête, casque, lunettes. Après chaque pièce : rendu côte à côte avec la photo (page jetable `lab/avatar.html`, non commitée), accord de Tom avant la suivante. Les avatars dérivés (coureur, garage) suivent si la pièce leur est commune.

## Laissé au constructeur
Cotes exactes, nombre de triangles (budget téléphone à respecter), réglage des zones de couleur.
