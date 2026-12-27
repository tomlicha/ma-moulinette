# Segments, classements et maillots (proposition approuvée par Tom le 2026-12-26)

## Intention

Donner une raison de se défier même sans rouler en même temps : des segments sur les parcours, un record du jour et un
record général pour chacun, des écarts en direct pendant l'effort, et un maillot distinctif que les autres voient.

Couvre les lots « chronos » et « classements » de [motivation.md](../../design/motivation.md), sans le fantôme. Le
classement de la semaine envisagé là-bas est remplacé par les dernières 24 heures et le record de tous les temps.

## Objectifs

- Des segments à vélo, courts (sprints) et longs (montées emblématiques), sur les parcours existants.
- Annonce avant le départ, arche et ligne au départ comme à l'arrivée, pour qu'on ne puisse pas les manquer.
- Pendant le segment : écart en direct avec le détenteur du record du jour et avec celui du record général, **désignés
  par leur nom**, et le classement des 24 dernières heures.
- Un « Hall of fame » : les records de tous les temps de chaque segment.
- Maillot à pois rouges pour qui détient un record du jour en montée, maillot vert pour un record du jour en sprint.

## Non-objectifs

Fantôme ; points de progression pour un record de segment ; catégories (poids, W/kg, femmes / hommes) ; segments créés
par les coureurs ; segments à pied ; classement général tous segments confondus ; notifications ; envoi à Strava.

**Échec, même si tout fonctionne** : un écran chargé ou une fenêtre à fermer en plein effort ; des arches de segment
qu'on confond avec les portes d'une séance ; un record pris avec l'aide d'un autre.

## Segments

Un segment est un tronçon d'une route, dans un sens, avec un identifiant qui ne change jamais. Distances en mètres
depuis le début de la route (`src/domain/course/`).

| Segment | Type | Route et tronçon | Longueur, pente |
|---|---|---|---|
| Alpe d'Huez | montée | `alpe-d211` 1320 → 14590 | 13,3 km, 8,4 % |
| Col des Érables | montée | `col` 110 → 6300 | 6,2 km, 5,7 % |
| La Spirale | montée | `spirale` 70 → 3190 | 3,1 km, 6,2 % |
| Camillien-Houde | montée | `montreal-camillien` 10 → 1590 | 1,6 km, 7,8 % |
| Les Collines | montée | `collines-est` 140 → 1590 | 1,45 km, 6,3 % |
| Le Mur | montée | `mur` 590 → 1890 | 1,3 km, 7,3 % |
| Polytechnique | montée | `montreal-polytechnique` 1990 → 2640 | 650 m, 6,0 % |
| Pagnuelo | montée | `montreal-pagnuelo` 1850 → 2340 | 490 m, 8,1 % |
| Chemin Duplessis | montée | `tremblant-duplessis` 4890 → 5270 | 380 m, 8,3 % |
| Sprint de la Vallée | sprint | `vallee` 1620 → 1920 | 300 m, plat |
| Sprint des Prés | sprint | `pres` 3120 → 3420 | 300 m, plat |
| Sprint du Canal | sprint | `canal` 100 → 400 | 300 m, plat |
| Sprint de Saint-Jovite | sprint | `tremblant-jovite` 2390 → 2690 | 300 m, plat |
| Tour du vélodrome | sprint | un tour de piste depuis la ligne d'arrivée | 503 m, plat |
| Sprint Pagnuelo | sprint | `montreal-pagnuelo` 20 → 320 | 300 m, plat |
| Sprint de la Crête | sprint | `crete` 2200 → 2500 | 300 m, presque plat |

L'Alpe n'a pas de sprint : son parcours n'a pas de plat. Deux segments ne se chevauchent jamais.

La longueur et le dénivelé de chaque segment sont figés par un test : si une route change, le segment prend un nouvel
identifiant, sinon ses anciens temps ne seraient plus comparables.

## Ce qui compte comme un temps

- Compte connecté, nom validé, vrai home trainer (jamais le simulé).
- Le segment entier, départ lancé, dans son sens. Le quitter à un carrefour, arriver au milieu (coureur rejoint,
  recalage) ou mettre la sortie en pause annule l'effort.
- Le temps est le temps écoulé, arrêts compris, interpolé entre deux pas de simulation (précision au dixième).
- Hors séance de groupe et hors suivi. **L'aspiration est coupée pendant un segment chronométré** : la vitesse ne dépend
  que de soi. En groupe ou en suivi : les arches sont là, sans chrono ni classement.
- En séance, le segment compte comme en sortie libre.
- Un seul rang par coureur et par classement : son meilleur temps. À égalité, le premier arrivé garde la place.
- **Record du jour** : meilleur temps terminé dans les dernières 24 heures (fenêtre glissante). **Record général** :
  meilleur temps de tous les temps.

## Pendant la sortie (à vélo)

1. **Annonce, 250 m avant** : nom, longueur, pente, et les deux records avec leur détenteur et leur temps ; puis
   « Départ dans 150 m ». Elle suit la route retenue au carrefour et disparaît si on en choisit une autre.
2. **Départ** : arche et ligne au sol, « C'est parti ! », le chrono démarre.
3. **Sur le segment**, sur le côté droit, en tête de l’encart de la carte — jamais au milieu (Tom, 2026-12-27 ; l’annonce,
   le chrono et le temps y sont aussi) :

   ```
     🔴 Marie C  −4,2 s      🏆 Paul D  +12,6 s          Arrivée dans 400 m
   ```

   - Écarts au dixième (Tom, 2026-12-27). « −4,2 s » : on est 4,2 s devant ce coureur au même endroit, en vert. « +12,6 s » : 12,6 s derrière, en rouge.
   - Devant le nom : un petit maillot (à pois ou vert selon le segment) pour le record du jour, une coupe pour le record
     général.
   - Même effort pour les deux records : une seule entrée avec les deux icônes. « Toi » quand c'est son propre record.
   - Aucun temps dans les 24 h : le record général seul. Aucun temps du tout : « Premier temps à poser ».
   - Les références sont celles du départ : un record battu pendant l'effort ne les change pas.
4. **En dessous, sa place en direct** : son rang parmi les temps des 24 h au même endroit du segment, sa ligne encadrée
   des coureurs juste devant et juste derrière, avec leurs noms et l’écart (5 lignes, 3 sur téléphone). Il faut pour cela
   les temps de passage de chaque coureur classé, pas seulement des records. Puis les coureurs proches reviennent.
5. **Arrivée** : arche à damier et ligne au sol ; quelques secondes, son temps, son rang du jour et général, et le
   maillot gagné.

**Arches** : visibles de loin (comme les portes de séance, 600 m), à pois rouges pour une montée, vertes pour un sprint,
avec le nom du segment en grand (« DÉPART · Le Mur · 1,3 km · 7,3 % », « ARRIVÉE · Le Mur »). Les portes de séance
restent sans texte et à la couleur de la zone. Départ et arrivée sont marqués sur la carte et le profil.

**Vélodrome** : les tours s'enchaînent, l'arrivée d'un tour est le départ du suivant. Pas d'annonce entre deux tours ;
le résultat tient en une ligne.

## Maillots

- Chaque détenteur d'au moins un record du jour en montée porte le maillot à pois rouges ; en sprint, le maillot vert.
  Plusieurs coureurs peuvent donc porter le même.
- Les deux à la fois : le vert (ordre du Tour de France).
- Il remplace le maillot choisi (ou le haut d'une combinaison) tant qu'on le détient, partout où le coureur est dessiné à
  vélo : sa vue, celle des autres, le garage, le portrait. Il part quand le record est battu ou a plus de 24 heures.
- Il ne se choisit pas au vestiaire et ne change rien à la physique.
- Le vert est **uni** : le maillot « vert et blanc » (celui de Marie) existe déjà et doit s'en distinguer.

## Hall of fame

Un écran ouvert depuis l'accueil : en tête, les porteurs actuels des deux maillots ; puis les segments par parcours
(longueur, pente, record du jour) ; un segment ouvre son top 10 de tous les temps (un temps par coureur, nom, temps,
date). Visible des coureurs connectés. Un visiteur est invité à se connecter.

Ni le poids ni la puissance d'un coureur ne sont montrés aux autres (la puissance et le temps d'une montée
suffiraient à deviner le poids).

## Données et serveur

- Table D1 `segment_efforts` (migration suivante) : compte, segment, instant d'arrivée, durée, temps de passage,
  puissance moyenne, masse, identifiant de sortie. `ON DELETE CASCADE` : la suppression du compte efface tout. La page de
  confidentialité le dit.
- Temps de passage tous les `max(10 m, longueur / 200)` : c'est ce qui permet l'écart en direct, calculé sur l'appareil.
- La page envoie l'effort à l'arrivée ; sans réseau, il part plus tard. Elle donne son **âge** et non son heure : le
  serveur date l'arrivée avec sa propre horloge, à la réception.
- Le serveur écarte l'invraisemblable : segment inconnu, vitesse moyenne au-delà de `MAX_SPEED_MS`, passages non
  croissants, puissance par kilo hors de portée pour la durée.
- Une lecture donne les classements, les détenteurs et leurs temps de passage. La page la fait au départ de la sortie et
  à chaque annonce.
- **Maillots des autres** : la salle temps réel les lit dans D1 et les dit à tous (à l'arrivée, après un effort, et
  périodiquement pour l'expiration). La page ne décide jamais du maillot d'un autre.

**Limite acceptée** : la page calcule le temps, et le poids est déclaré par le coureur ; se déclarer plus léger aide en
côte. Entre amis, les bornes du serveur suffisent.

## Approches

1. **La page chronomètre, le serveur vérifie et classe (retenue, choix de Claude)** : précis, les écarts en direct ne
   dépendent pas du réseau, un effort hors ligne n'est pas perdu. Falsifiable.
2. La salle temps réel chronomètre à partir des positions reçues : ces positions sont elles aussi calculées par la page,
   donc pas plus sûr ; un réseau qui tombe perd l'effort.
3. La page envoie toute la trace et le serveur rejoue la physique : plus strict, mais lourd, et le poids et la puissance
   restent déclarés par la page.

## Contraintes

- Couches et classes à responsabilité unique ([architecture](../../architecture.md)), rien dans `main.ts` ; écrans chargés
  à part (budget de lancement).
- HUD : [hud.md](../../design/hud.md) à mettre à jour ; rien sous 12 px réels sur téléphone, rien à toucher en plein
  effort.
- Arches, maillots et Hall of fame : skill `design-iteratif`.
- Entrée de nouveauté ; scénario e2e sur les cinq profils, joué par la CI.

## Découpage proposé

Chaque lot est utilisable seul.

1. Segments, chrono, annonce, arches, résultat (temps personnels de la sortie).
2. Envoi au serveur, classements, écarts en direct avec les noms, top 5 des 24 h.
3. Maillots, pour soi et vus par les autres.
4. Hall of fame.

## Laissé au réalisateur

Libellés, dessin des arches et des maillots, forme des adresses et des
messages de salle, cadence du rafraîchissement, réglage des bornes de vraisemblance.
