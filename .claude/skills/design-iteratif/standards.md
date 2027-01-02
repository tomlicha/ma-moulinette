# Standards de qualité du design

Ce que Tom attend de tout travail d'apparence. **À lire avant de commencer, et à cocher sur les captures avant de montrer.** La chasse aux défauts du [skill](SKILL.md) dit quoi chercher ; ici, ce qu'un résultat doit respecter.

## Tenir la liste à jour

Tout retour de Tom sur l'apparence (reproche, préférence, « j'aime ») devient une règle **dans le même changement que la correction, sans qu'il le demande** : ajouter ou préciser une règle, puis une ligne au journal. La règle vaut pour tous les objets, pas seulement celui du retour. Un retour qui contredit une règle la remplace.

## Règles

### Jonctions et assemblages

- **J1. Bord net.** La limite entre deux pièces ou deux couleurs est un seul trait voulu : ni dents de scie, ni taches, rien qui ressemble à de la peinture écaillée. Dessiner ce bord avec les sommets mêmes du maillage, pas avec un seuil sur une grille.
- **J2. Pièce lisible en entier.** Un raccord, une bague ou un col se voit tout autour du joint, pas seulement par des pointes qui émergent du tube voisin.
- **J3. Rien ne dépasse.** Aucun bout de tube (hauban, fourreau, tige) ne sort d'un joint : il finit à l'intérieur de la pièce qui le reçoit.
- **J4. Chaque joint en gros plan.** Regarder chaque jonction de près et des deux côtés, même celles que la capture de Tom ne montre pas.

### Ensemble

- **E1. Tient de près.** L'objet se regarde au garage en gros plan : un rendu correct de loin ne suffit pas.
- **E2. Les détails qui font l'objet.** Une forme lisse d'une seule couleur est grossière : un objet montre les pièces du vrai (chaussette : liseré, côtes, maille du pied, talon, pointe, maintien de la voûte, ouverture creuse), en contrastes qui se lisent encore à la taille d'une case et sur toutes les couleurs, noir compris. Le dessin de secours les montre aussi.
- **E3. Proportions relevées sur le vrai.** Avant de modéliser un objet du réel, trouver une photo de profil d'un vrai produit, en relever le contour (hauteurs, largeurs, angles), puis mettre le rendu **côte à côte** avec elle avant de montrer. De mémoire, les proportions sont fausses.
- **E4. La couleur d'une pièce est la sienne.** Ses tons secondaires (talon, bandes, liseré) se tirent de sa seule couleur ou du blanc, jamais de la palette d'une autre pièce : le cycliste porte la chaussette qu'il veut avec le maillot qu'il veut.
- **E5. Une pièce se montre comme en boutique.** La case présente l'article comme une marque de vélo le vend (chaussette : seule, de profil sur un pied fantôme, jambe haute et fine, revers plat), avec un motif graphique étudié chez les marques (nom vertical, bandeau, jambe aéro à pied contrasté) sous notre nom et notre marque, jamais les leurs. Avant de dessiner, regarder les photos de produits de plusieurs marques. Quand le reproche porte sur la **présentation**, ne pas refaire l'objet porté par le personnage.
- **E6. Un dessin net vaut mieux qu'un 3D approximatif.** Pour une pièce que le modèle du personnage n'a pas, préférer un dessin (SVG) au contour relevé à une forme 3D générée.
- **E7. Ce que la case montre, le personnage le porte.** Un motif dessiné au vestiaire (bandeau, nom, marque) se retrouve sur l’avatar, mêmes tons : changer l’un, c’est vérifier l’autre **côte à côte**.

### Objets du réel

- **R1. Partir de photos de vrais produits**, plusieurs et sous plusieurs angles, et reprendre les détails qui les font reconnaître (un bidon : gorge, bouchon vissé, tétine). Sans marque ni logo imité.
- **R2. Un équipement spécialisé a sa forme propre.** Un bidon aéro n'est pas un bidon rond posé ailleurs : étudier sa silhouette, son montage et son usage (paille, trappe de remplissage) avant de modéliser. Le réservoir aéro validé : un profil d'aile posé entre les prolongateurs, avec trappe et paille.
- **R3. Tout est tenu.** Rien ne flotte ni ne s'enfonce : un bidon a son porte-bidon, qui a son attache ; vérifier le jeu avec le tube.

### Cheveux

- **C1. Des mèches, pas une masse.** On doit voir des cheveux : des mèches, une lisière grainée, des pointes effilées ; une queue de cheval a du volume vue de dos comme de profil.
- **C2. Aucun reflet gris** sur le contour, aucune mèche qui barre le visage ou l'oreille d'un fil.

### Détails et pièces posées

- **D1. Un écusson reste sur une seule toile,** à plat, entier : jamais à cheval sur deux pièces ni pendant dans le vide.
- **D2. Aucune tache sombre ni carré noir** là où deux surfaces se recouvrent : regarder chaque flanc de près.
- **D3. Alléger sans rien enlever :** une optimisation qui retire un détail visible est refusée ; comparer avant et après à la même échelle.
- **D4. Chaque case du vestiaire est lisible :** la pièce la remplit. Après tout changement de zones, regarder toutes les cases, vélo et course.

## Journal des retours

| Date | Retour de Tom | Règles |
|---|---|---|
| 2027-01-02 | « La peinture du vélo aux jonctions semble étrange » (raccords de La Classique) | J1 à J4, E1 |
| 2027-01-02 | « Il faut revoir le design de la chaussette dans la penderie, trop grossière » | E2 |
| 2027-01-02 | « Ce n'est toujours pas satisfaisant » puis « les proportions sont mauvaises » (la chaussette refaite de mémoire : trop épaisse, revers en bourrelet, bandes de tennis) | E3 |
| 2027-01-02 | « La couleur de la chaussette n'est pas nécessairement associée au maillot » | E4 |
| 2027-01-02 | « Continue d'itérer, c'est moche » (chaussette 3D tricotée, terne et bosselée) | E5, E6 |
| 2027-01-02 | « Le but n'était pas de redessiner la chaussette mais la forme donnée dans la boutique, mais faisons aussi le design ; inspire-toi des marques de vélo » | E5 |
| 2027-01-02 | « Assure-toi d'avoir des standards de qualité des designs, que tu suivras et mettras à jour avec mes retours » | ce fichier |
| 2027-01-02 | « Des cheveux qui ne paraissent pas du tout naturels », « itère encore » | C1, C2 |
| 2027-01-02 | « La Fusée a sur le côté des carrés noirs qui ne devraient pas être là » | D2 |
| 2027-01-02 | « C'est n'importe quoi sur la visière » (le logo) | D1 |
| 2027-01-02 | « Des designs plus optimisés », « pas moins détaillés » | D3 |
| 2027-01-02 | « En course, l'icône du garage ne fonctionne pas » (casquette grosse comme un point) | D4 |
| 2027-01-02 | « Le design des bidons n'est pas réaliste, prends de meilleures références ; les bidons aéro du vélo de triathlon sont très spécifiques, étudie-les bien » | R1 à R3 |
| 2027-01-02 | « Réservoir validé » (le réservoir aéro entre les prolongateurs) | R2 |
| 2027-01-02 | « Le design vestiaire ne matche pas le design sur l’avatar » (chaussettes érable) | E7 |
