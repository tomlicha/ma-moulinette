# Le kit du coureur : nouvelles coiffes, nouvelles chaussures, cheveux refaits

## Pourquoi

La casquette du coureur est trop simple et mal ajustée, les cheveux ne paraissent pas naturels, et le vestiaire n'a
rien à faire gagner en course à pied. Tom veut des coiffes et des chaussures réalistes et jolies, débloquées par la
progression. Les formes ont été validées sur des prototypes 3D (`tools/preview/essais/`, jetables).

## Ce que voit le cycliste

| Pièce | Quand | Ce qu'elle est |
|---|---|---|
| Casquette retravaillée | tout de suite, pour tous | six panneaux, visière courbée, réglage arrière, logo devant ; remplace l'actuelle |
| Cheveux | tout de suite, pour tous | des mèches ; les deux personnages, à vélo, à pied et au garage |
| Visière | niveau 3 | bandeau à liseré, logo devant |
| Fusée (chaussure) | niveau 7 | mousse très haute, talon débordant, deux capsules visibles à l'avant, un éclair |
| Bob | niveau 12 | toile souple, galon, bord tombant, logo devant |
| Céleste (chaussure) | niveau 18 | mousse striée à deux tons, bout relevé, tige en dégradé, deux chevrons |

- Une pièce se débloque **toute seule** au niveau dit, sans prendre la place d'un choix de niveau. Un cycliste déjà
  au-delà l'a dès la mise à jour. Le niveau se gagne à vélo, comme aujourd'hui.
- Avant son niveau, la pièce se voit au vestiaire, verrouillée, avec « Niveau N ».
- La couleur « Casquette » va sur les trois coiffes, la couleur de chaussure sur les trois chaussures. L'éclair, les
  chevrons, le col et les lacets foncés suivent la couleur secondaire du maillot, comme la bande de la chaussure
  actuelle : sur les planches ils étaient sombres, avec un maillot à parements clairs ils seront clairs. Les
  capsules (orange), le liseré (rouge) et le logo gardent leurs couleurs.
- Le logo est celui de l'application (le M des cols, `public/favicon.svg`), en pièce cousue sur le devant. La caméra
  de la sortie suit de dos : on le voit au vestiaire et au garage, pas pendant la course.
- Les amis voient la coiffe et les chaussures qu'on porte.
- Noms « Visière », « Bob », « Fusée », « Céleste », sans marque ni logo imité.

## Approches pour le poids

Demande : plus léger, sans rien perdre du détail.

1. **Détail entier, maillage allégé à la source (retenue)** : grilles et tubes juste assez fins pour les reliefs et les
   motifs, faces jamais vues retirées. Comparaison faite image par image sur les prototypes.
2. Un modèle simplifié pour le jeu (environ 6 000 triangles) : écarté, les lacets, œillets et coutures y passaient.
3. Allègement automatique après coup (simplification du maillage) : essayé et écarté, il plissait la mousse et
   trouait les motifs.

| Pièce | Prototype | Allégé |
|---|---|---|
| Casquette | 46 000 | 12 300 |
| Visière | 30 000 | 7 400 |
| Bob | 52 000 | 10 400 |
| Fusée (une chaussure) | 84 000 | 41 300 |
| Céleste (une chaussure) | 71 000 | 38 700 |
| Cheveux (homme) | 22 000 | 16 000 |

Une paire de compétition pèse donc environ 80 000 triangles, plus que le coureur actuel entier (63 000). Les coiffes
et les chaussures nouvelles se chargent seulement quand on les porte ou les regarde, et les coureurs vus de loin en
prennent la version légère. La cadence d'image est mesurée avant et après ; si elle baisse sensiblement, la décision
revient à Tom. Dessiner la maille et les rainures par le matériau plutôt que par la géométrie diviserait le poids des
chaussures ; ce n'est pas prévu ici.

## Décisions déjà prises dans ce document

- Deux emplacements de vestiaire nouveaux, modèle de coiffe et modèle de chaussure, pour la course seulement. Gardés
  et échangés avec le compte ; une version plus ancienne de l'application les garde sans les montrer.
- Les pièces non portées au départ se chargent à la demande, comme les casques, et sont montées sur l'os de la tête
  ou du pied. La casquette, la chaussure d'origine et les cheveux restent dans les personnages.
- Au passage de niveau, la fête annonce la pièce débloquée.
- La queue de cheval (encore plate, bords sombres) et le reflet gris des cheveux sont corrigés avant d'entrer.
- Le jeu ne dessine que l'avant des faces : mèches et rubans doivent regarder dehors, et les captures de contrôle se
  font ainsi.

## Livraison

Trois pull requests, dans cet ordre, chacune avec ses tests, son scénario sur les cinq appareils et son entrée de
nouveauté :

1. cheveux et casquette retravaillée ;
2. déblocage par niveau, Visière et Bob ;
3. Fusée et Céleste.

Les scripts d'essai sont retirés avec la première ; les suivantes reprennent leur code depuis l'historique.

## Hors sujet

La tenue à vélo, la boutique, un choix de coiffures, d'autres pièces à débloquer.

## Laissé à la réalisation

La découpe exacte des triangles entre les détails, les cadrages des photos du vestiaire, le nom des zones de couleur
nouvelles.
