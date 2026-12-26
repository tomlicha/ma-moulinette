# Séance de groupe : tes jambes te placent

26 décembre 2026. Taille : petite. **Approuvée par Tom le 26 décembre 2026.** Fonction actuelle : [groupe.md](../../design/groupe.md).
Lot **B** des trois demandés par Tom, après [A, un peloton qui vit](2026-12-26-peloton-vivant-design.md) ; C, la balade de groupe, aura sa propre conception.

## Intention

Dans le peloton, la place ne dépend de rien que le cycliste fait : il a l'impression d'un décor réglé d'avance.
**But** : je pousse, je passe devant ; je faiblis, je glisse derrière ; les autres le voient.
**Hors sujet** : comparer des watts, sortir du groupe, la physique, la distance, le fichier d'activité, la sortie sans séance (C).
**Raté si** : quelqu'un va et vient entre deux places, des fractions courtes font l'accordéon, on passe devant sans avoir poussé, deux écrans restent en désaccord, ou des vélos se traversent.

## Ce qu'on voit

| Place | Quand | Ce qu'on y fait |
|---|---|---|
| **Devant** | au-dessus de la consigne | en tête tant que ça dure ; à plusieurs, on se relaie entre soi |
| **Dedans** | on tient la consigne | les relais d'aujourd'hui |
| **Derrière** | en dessous | en queue, sans relais |

- Un coureur qui ne pédale plus reste tout à l'arrière, comme aujourd'hui.
- Si tout le monde est à la même place, le peloton est exactement celui d'aujourd'hui.
- On y va en glissant, à la vitesse des relais.
- En tête, on voit au mieux son voisin et le rang juste derrière (la caméra ne change pas) ; en queue, on voit tout le monde.

## La consigne, et l'écart

- La consigne est celle de la séance **telle qu'écrite**, à sa propre FTP. Monter l'intensité à 105 % fait donc passer devant ; la baisser à 90 % fait glisser derrière.
- Bloc libre ou effort maximal (pas de consigne) : on se compare à sa FTP.
- L'écart est la moyenne des watts mesurés divisée par la moyenne de la consigne, sur les 15 dernières secondes retenues.
- Les 5 secondes qui suivent un changement de consigne (nouveau bloc) ne sont pas retenues, le temps que le home-trainer et les jambes s'alignent. Sur des fractions courtes, la mesure enjambe donc plusieurs blocs au lieu de faire l'accordéon. Une rampe n'est pas un changement.
- Devant : à partir de 103 % ; on en sort sous 101 %. Derrière : sous 95 % ; on en sort à 97 %.

## Comment les écrans s'accordent

Chaque appareil décide **sa** place (devant, dedans, derrière) et ne l'annonce que quand elle change ; la salle la transmet au groupe et la donne à ceux qui arrivent. Ni watts ni FTP ne sont échangés en plus. Les places à l'image restent calculées par chaque appareil, comme pour les relais.

## Façons de faire envisagées

| | Façon | Ce qu'on échange |
|---|---|---|
| 1 | Trois places : devant, dedans, derrière | on sait pourquoi on est là ; 104 % et 120 % donnent la même place |
| 2 | Tout le monde rangé par effort | suit finement ; plus de relais, et 1 % d'écart fait permuter sans arrêt |
| 3 | Quelques mètres en plus ou en moins selon l'écart | le plus nuancé ; chevauchements probables, petits écarts invisibles |

**Retenu : 1** (choix de Tom). Ce qui compte comme effort : l'écart à sa consigne (choix de Tom), et non la cadence ni les watts par kilo.

## Vérifications

- Tests unitaires : les seuils et leur hystérésis, les secondes ignorées au changement de consigne, les trois places sans chevauchement de 2 à 16 coureurs, personne dans l'axe derrière soi.
- Salle : la place annoncée arrive aux membres et aux retardataires.
- Scénario e2e de groupe étendu (monter l'intensité fait passer devant), joué par la CI sur les cinq profils.
- Entrée de nouveauté ; `groupe.md` mis à jour.

## Décidé par moi, à corriger au besoin

- Pas de nouveau texte à l'écran : la place suffit à le dire.
- Les seuils (103, 101, 95, 97 %) et les durées (15 s, 5 s) sont des points de départ, réglés à l'usage.

## Laissé à la réalisation

Forme du message réseau ; découpage des classes ; espacement exact entre les trois places.

## Réglages faits en route

- **Changer de place** : ceux qui descendent bougent d'abord, ceux qui remontent ensuite ; chacun passe par le côté de sa file. Sans cela, des coureurs restaient superposés plusieurs secondes.
- **« Des vélos se traversent »** : pendant un changement de place, deux silhouettes peuvent encore se frôler, moins de 2 s (un coureur qui s'arrête en superpose déjà 1,6 s). Les relais restent sous 0,4 s.
- **Pendant un changement de place**, on remonte et on redescend à 4 m/s au lieu de 2 : on ne traîne pas au milieu des autres, ni dans la roue du cycliste.
- **Relais et changement de place** : la rotation tourne sur tout le groupe, puis chacun reste à sa place. Un seul qui change ne rebat pas les autres (avec un compte par place, comme au plan, tout le peloton se remélangeait plus on roulait).
- **Roue libre** : moins de 3 s sans pédaler ne compte pas dans la moyenne, comme pour l'arrêt. Sans cela, 1 s suffisait à passer derrière.
- **Course à pied** : la consigne est une allure, on reste dedans.
