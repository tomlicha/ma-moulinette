# Le garage donne sur la route

Spécification du 9 décembre 2026. **Rien n'est codé.** Elle fait évoluer le garage de l'accueil ([docs/design/accueil-garage.md](../../design/accueil-garage.md)) : le décor, la façon de montrer les appareils, la porte et les amis.

| Ordinateur | iPhone en paysage |
|---|---|
| ![](../../design/captures/garage-porte-ouverte/ordinateur.jpg) | ![](../../design/captures/garage-porte-ouverte/iphone.jpg) |

Ces images sortent de la vraie scène 3D, avec des décors jetables. Elles fixent la composition, les matières et les couleurs. Les formes (chaussures, support du vélo, trophées, plantes) restent à affiner. [Maquettes comparées](https://claude.ai/artifact/GNHaN7R3AHSTsTt82z5Esu) (privées).

## Intention

Le personnage **sort rouler dans le monde** : un vélo monté sur un home trainer et un tapis de course n'ont plus de sens dans son garage (Tom, 9/12). Le garage devient le point de départ d'une sortie dehors, et il est plus beau : la porte ouverte sur la route, un toit, des trophées.

## Objectifs, non-objectifs, anti-objectifs

- **Objectif** : plus aucun home trainer ni tapis de course dessiné dans le garage, ni chez soi ni chez les amis.
- **Objectif** : on voit d'un coup d'œil qu'on va sortir : la porte est levée sur une route.
- **Objectif** : on sait toujours quels appareils sont connectés, et toucher un objet choisit toujours le sport.
- **Non-objectif** : montrer au repos le vrai monde du parcours par la porte. Le dehors reste un décor générique, le même pour tous les parcours.
- **Non-objectif** : changer l'écran Appareils (« Ton garage »), les panneaux, le tableau, l'ordinateur, la ligne « Rouler », l'ancien menu.
- **Anti-objectif** : un garage lent à apparaître, ou qui dessine en continu au repos.
- **Anti-objectif** : du bois sur les murs ou le toit (Tom, 9/12). C'est un garage, pas un chalet.

## Approches

| | Approche | Ce qu'elle coûte | Retenue ? |
|---|---|---|---|
| A | L'atelier : brique, pied d'atelier, outils, porte fermée. | Le moins de travail, mais le dehors reste caché. | Non |
| B | La porte ouverte sur la route. | Le dehors est toujours dessiné. | **Oui** (Tom, 9/12) |
| C | Le vestiaire : maillots, coupes, médailles. | Parle peu du dehors. | Seulement son étagère à trophées, ajoutée à B (Tom, 9/12) |

## Décidé par Tom

- B, avec l'étagère à trophées de C.
- Un toit.
- Pas de bois sur la structure : toit en tôle claire sur poutres d'acier, murs en parpaings peints en crème.

## La pièce

De gauche à droite, au mur du fond :

| Objet | Ce que c'est | Au toucher |
|---|---|---|
| Placard | métal bleu, casque et bidon dessus | « Ton matériel » (inchangé) |
| Étagère à trophées, **nouvelle** | au-dessus du tableau | l'écran Défis |
| Tableau | la séance, au feutre (inchangé) | « Ta séance » |
| Personnage | adossé à droite du tableau, au bord de la porte (inchangé) | « Ta fiche » |
| Porte | large (de l'actuelle place de l'affiche au bord droit), levée, rideau terracotta enroulé en haut, encadrement acier | « Rouler avec d'autres » |
| Bandeau du parcours | remplace l’affiche, en travers du haut de la porte (voir ci-dessous) | « Ton parcours » |
| Vélo | entier, devant l'ouverture, sur un petit support de sol | choisit le vélo |
| Chaussures de course | sur un paillasson devant le banc, à la place du tapis | choisit la course à pied |
| Bureau, ordinateur, enveloppe | à droite (inchangés) | inchangé |

Aussi : plantes en pot, banc, sol en béton, plinthe terracotta, soleil qui entre par la porte (nappe claire au sol), ombres douces sous les objets.

**Toit** : tôle ondulée claire, poutre d'acier anthracite au mur du fond, poutrelles qui viennent vers la caméra. Il ne doit laisser voir aucun ciel au-dessus des murs, sur aucun format d'écran. Sur téléphone, le cadrage prend un peu plus de hauteur (`HALF_HEIGHT` 1,45 → 1,62 environ dans `garage-camera.ts`), sinon le toit sort de l'écran ; l'ordinateur ne change pas.

## Le bandeau du parcours

Le choix du parcours doit se voir d'un coup d'œil (Tom, 9/12 : le panneau au bord de la route était « trop peu visible »).

- En travers du haut de l'ouverture, large d'environ 2,4 m sur 0,48 m. Il ne cache ni les amis ni le vélo.
- Fond or vif (#ffc21a), liseré crème, texte sombre : le **nom** en très grand, la distance et le dénivelé dessous, le **profil** à droite, et une pastille **« Changer › »**.
- Un nom long se réduit pour tenir, il n'est jamais coupé (« Ascension de l'Alpe d'Huez »).
- Dessiné dans un canevas, avec le vrai profil du parcours. En changeant de parcours, il est remplacé avec le petit rebond de l'affiche actuelle.
- Au « Rouler », il remonte avec le rideau avant que la porte redescende.

## Les appareils

Le vélo et les chaussures sont **toujours là** : ils remplacent les contours en pointillés. Ce qui change avec le matériel est une pastille.

- **Vélo** : pastille verte sur le moyeu arrière quand le home trainer est connecté. Sinon pastille grise et l'étiquette « À brancher ».
- **Chaussures** : même règle avec le tapis de course.
- **Toucher** : connecté, l'objet choisit le sport ; sinon le personnage va au placard, comme aujourd'hui.
- **« Ajouter »** : le personnage va au placard et rapporte son carton comme aujourd'hui, puis la pastille s'allume (le home trainer et le tapis n'apparaissent plus).
- La ceinture cardio et le capteur de foulée restent portés par le personnage.
- Les panneaux et l'écran Appareils gardent les mots « home trainer » et « tapis » : c'est ce qu'on branche en vrai.

## L'étagère à trophées

Elle montre les [défis](../../design/defis.md) réussis, recalculés depuis le carnet comme sur l'écran Défis.

- Un objet par défi réussi, selon sa rareté : 500 points, grande coupe dorée ; 150, coupe argentée ; 50, médaille.
- Au plus 3 coupes (dessus) et 5 médailles (pendues dessous) ; les plus rares d'abord, puis les plus récentes.
- Aucun défi : l'étagère est là, vide. Elle se remplit avec les sorties.
- Elle se remplit **après la première image** du garage : le carnet ne retarde pas l'apparition.
- Le bouton posé dessus dit le compte (« 4 défis sur 22 »), pour les lecteurs d'écran aussi.

## La porte, le dehors, les amis

- La porte est **levée au repos**. La toucher ouvre la liste « Rouler avec d'autres » ; elle ne se lève et ne se ferme plus à la main.
- Le dehors : ciel dégradé et nuages, montagnes enneigées, pelouse, arbres à facettes, une route qui part de la porte vers le col.
- **Amis** : sur la route avec leur vélo, plus de home trainer. Trois au plus, comme aujourd'hui, avec leur nom et « Rejoindre ».
  - Un ami **en ligne** attend au bord de la route, un pied à terre.
  - Un ami **qui roule** est en position sur son vélo, **immobile** : un pédalage sur place referait penser au home trainer, et ferait dessiner le garage en continu. Son nom dit qu'il roule.

## Le départ

Rien ne change dans la règle de la porte sur le vrai monde ([spec](2026-12-08-porte-sur-le-monde-design.md)) : la porte étant levée, elle **redescend, puis se relève sur le vrai monde** quand il est prêt. Le bandeau remonte et les amis du décor disparaissent avec la porte baissée. Le chemin sans trajet reste tel quel.

Ce qui change : le personnage prend le vélo **sur son support**, plus sur le trainer (et « Annuler » l'y repose).

Le changement en cours « attendre le départ sur la route » ([spec](2026-12-09-depart-sur-la-route-design.md), branche `depart-sur-la-route`) touche le même code. **Ce chantier commence après sa fusion.**

## Contraintes

- Couches ([docs/architecture.md](../../architecture.md)), rien dans `main.ts`. Places des objets dans `domain/garage/layout.ts` ; décor dans `render/garage/` ; choix des trophées en règle pure et testée dans `domain/`.
- Suivre la compétence `.claude/skills/scenes-animees`. Aucune image au repos. Textures dessinées dans un canevas, rien à télécharger. Le décor fixe se réunit en peu de maillages (`mergeStatic`).
- Mesurer avant et après avec `tools/perf/garage-bench` (démarrage, appels de dessin, triangles). Le budget de lancement (165 Kio) n'est pas touché : le garage est chargé à part.
- Rendu léger (GPU faible, mouvements réduits) : même décor, sans ombres.
- iPhone bord à bord ; la barre « Ta sortie » reste à droite sur téléphone et ne doit couvrir ni les chaussures ni le vélo.
- Cinq profils : étendre le scénario `garage` (porte, vélo, chaussures, étagère, ami à rejoindre). Le garage est en rendu figé en CI : l'aspect et la fluidité se vérifient sur l'appareil, et la PR le dit.
- Nouveauté : une entrée `improved`, par exemple « Ton garage ouvre sur la route ».
- Docs : mettre à jour `docs/design/accueil-garage.md` (plan du garage, porte, appareils) à la livraison.

## Choix de Claude (à relire)

1. La porte reste levée et la toucher ouvre la liste des autres coureurs.
2. L'affiche du parcours devient un bandeau au-dessus de la porte (préféré à un grand panneau planté à droite).
3. Le dehors est le même quel que soit le parcours.
4. Un appareil absent : vélo et chaussures restent, pastille grise « À brancher ».
5. Les amis ne pédalent pas dans le garage.
6. L'étagère : règle des coupes et des médailles ci-dessus, vide au début.

## Laissé au constructeur

Formes détaillées des chaussures, du support et des trophées ; teintes exactes ; position des poutrelles ; noms des identifiants (`treadmill` peut rester ou devenir `shoes`).
