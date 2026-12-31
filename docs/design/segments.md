# Segments chronométrés

Des portions de route nommées (montées et sprints) qu'on chronomètre en roulant à vélo. La cible complète (records,
classements, maillots) est dans la [spec](../superpowers/specs/2026-12-26-segments-classements-design.md) ; ce document
dit ce qui est en place.

## En place (lots 1 à 4, 2026-12-30)

- **Catalogue** (`src/domain/segments/catalog.ts`) : 51 segments, des routes et des portions fixes, dont deux tours complets, les 21 virages de l'Alpe et, à Tremblant, des secteurs et des descentes. Placés sur le trajet à
  mesure qu'on avance : changer de route au carrefour change ce qui s'annonce.
- **Arches** (`src/render/world/segment-arches.ts`) : départ et arrivée, avec une ligne au sol (blanche au départ, à damier
  à l'arrivée), visibles à 600 m, et des **barrières** des deux côtés sur les 50 m avant la ligne (`barrier.ts`). Près du
  début d'une route, elles continuent sur celle qui arrive dans son axe ; elles s'interrompent devant une autre route ou
  une rue transversale. Le vélodrome garde son portique et sa ligne. En ville, rien ne stationne devant une arche sur les
  70 m qui la précèdent (`archClearings`).
- **Montées** (`climb-arch.ts`), comme au sommet d'un col du Tour (demande de Tom, 2026-12-30) : un gros boudin gonflable à
  pois rouges aux épaules rondes, couronné de deux sommets ; une banderole rouge avec la **catégorie** (`category.ts` :
  longueur × pente, de 4 à HC), le nom, la longueur et la pente ; barrières et oriflammes à pois (dix de chaque côté, jusqu'à 70 m) ; « ALLEZ ! » peint sur
  la route avant le départ. Ni marque ni logo du Tour ou de ses partenaires.
- **Départ d'un sprint** (`sprint-arch.ts`) : arche gonflable effilée, arrondie et penchée vers l'avant, deux petites
  ailes de chaque côté, un éclair au sommet, une banderole courbe (« SPRINT », le lieu, « DÉPART », la longueur), des
  barrières vertes au liseré jaune, dix
  oriflammes de chaque côté dans les 70 m qui précèdent et cinq flèches néon animées dans les 24 m avant la ligne (jaune et vert, sans rien de dressé sur les bords).
- **Chrono** (`timer.ts`) : annonce 250 m avant, départ lancé en franchissant la ligne, instants interpolés entre deux
  pas, sans aspiration pendant l'effort.
- **À l'écran** (`src/ui/ride/segment-*`) : sur le côté droit, en tête de l'encart de la carte (demande de Tom, 2026-12-27 :
  jamais au milieu), « Le Mur · 1,3 km · 7,3 % » et « Départ dans 150 m », « C'est parti ! » 2 s, le temps et « Arrivée
  dans 400 m », puis le temps final 6 s. Quand le tour suivant est déjà parti (vélodrome), ce temps tient en une ligne
  sous le chrono (« Précédent : 59,1 s · 2e »). Sur téléphone, il prend la place de la carte ; au carrefour, la carte revient. Départ et arrivée en
  losanges sur la carte et le profil.

## Tours complets (2026-12-30)

- **Quoi** : le tour du GP de Montréal (12,6 km) et celui de Mont-Tremblant (90,7 km), de la ligne à la même ligne, à 22 m
  du départ du parcours, sous l'arche d'arrivée (`LAP_LINE_M`, `col-des-erables.ts`). Sans maillot.
- **Chrono en fond** : un second chrono (`app/segment-session.ts`), à côté de celui des montées et des sprints. En route il
  ne montre rien et ne coupe pas l'aspiration, contrairement aux montées et aux sprints ; à la ligne, le temps et les rangs
  s'affichent comme pour un segment, et le tour suivant part aussitôt.
- **Placement** (`placeLaps`) : sur les routes déjà prises, sans regarder plus loin. Quitter le circuit, mettre en pause ou
  devenir inéligible perd le tour en cours ; il repart au passage suivant sur la ligne.
- Un temps jusqu'à 12 h est accepté (`upload.ts`).

## Virages de l'Alpe d'Huez (2026-12-30)

- **Quoi** : 21 secteurs, d'un panneau de virage au suivant sur la D 211 (`alpe-virage-21` à `alpe-virage-1`, le dernier
  jusqu'à l'arrivée), de 185 m à 2,4 km. Leurs bornes sont figées dans le catalogue ; un test les compare à `findHairpins`.
- **Comme un tour complet** : un chrono en fond, rien à l'écran en route, pas d'arche (les panneaux sont là) ni de
  maillot. La montée entière (`alpe-dhuez-21`) se chronomètre en même temps et garde l'écran : un temps de virage tient en
  une ligne sous son chrono. À l'arrivée, les deux finissent ensemble et c'est la montée qui s'affiche.
- **Au Hall of fame**, leur propre groupe, « Virages de l'Alpe ».

## Mont-Tremblant (2026-12-31)

Demande de Tom : le segment du chemin Duplessis n'était pas le bon, et le reste du parcours en manquait.

| Segment | Sorte | Où (route, abscisses en m) | Longueur | Source |
|---|---|---|---|---|
| Montée Ryan vers la 117 | secteur | `ryan` 100 → 9340 | 9,2 km | la route entière |
| Descente Ryan | descente | `ryan` 4780 → 5480 | 700 m, −4,7 % | profil mesuré |
| 117 vers Labelle | secteur | `117` 880 → 22 490 | 21,6 km | Strava 4291158 |
| Descente de la 117 | descente | `117` 5150 → 7190 | 2,0 km, −4,7 % | profil mesuré |
| Côte de la 117 | montée | `117` 7190 → 5150 (retour) | 2,0 km, 4,7 % | profil mesuré |
| 117 vers Tremblant | secteur | `117` 22 490 → 880 (retour) | 21,6 km | l'aller, retourné |
| Côte Ryan | montée | `ryan` 5480 → 4780 (retour) | 700 m, 4,7 % | profil mesuré |
| Montée Ryan vers le village | secteur | `ryan` 9340 → 100 (retour) | 9,2 km | l'aller, retourné |
| Chemin Duplessis | montée | `duplessis` 1870 → 5350 | 3,5 km, 2,5 % | Strava 7405578 |
| Chemin Duplessis jusqu'au demi-tour | secteur | `duplessis` 30 → 8780 | 8,8 km, +106 m | demande de Tom |
| Chemin Duplessis aller-retour | aller-retour | `duplessis` 30 → bout → 30 | 17,6 km | demande de Tom |
| Raidillon Duplessis | montée | `duplessis` 5700 → 5520 (retour) | 180 m, 8,3 % | Strava 10067711 (13,7 % sur Strava : notre profil est lissé) |
| Descente Duplessis | descente | `duplessis` 5350 → 2630 (retour) | 2,7 km, −3,1 % | profil mesuré |

- **Aller-retour** : en fond lui aussi, avec son propre chrono, car il part de la même ligne que la montée jusqu'au
  demi-tour. Il est posé au fur et à mesure, comme un tour complet.
- L'ancien « Chemin Duplessis » (380 m, `duplessis`) est remplacé : il n'avait aucun temps.
- **Secteurs et descentes** : comme un tour complet, un chrono en fond (un par sorte), rien à l'écran en route, ni arche ni
  maillot, pas d'aspiration coupée. Les montées ont leur arche et leur maillot à pois, comme ailleurs.
- L'exploration des segments de Strava (`/segments/explore`) est refusée à l'application : les segments sans numéro
  Strava ci-dessus viennent du profil de nos routes et de noms relevés sur des sites publics.

## Records et classement (compte connecté)

- **Place en direct** : son rang parmi les coureurs des 24 h passés au même endroit du segment (le général si personne),
  sa ligne et ses voisins avec l'écart (5 lignes, 3 sur téléphone). Au-dessus, les détenteurs du record du jour (petit
  maillot, à pois ou vert) et du record général (coupe), avec l'avance (vert, −) ou le retard (rouge, +), au dixième de seconde. L'annonce donne
  leurs temps ; l'arrivée, ses rangs. La liste des coureurs proches revient après le segment.
- **Serveur** (`src/server/segments.ts`, table `segment_efforts`, migrations 0026 et 0027) : `GET /api/segments` (classements),
  `POST /api/segments/efforts`. Il faut un compte au nom validé ; le serveur date les temps et ne garde que les plausibles
  (`domain/segments/upload.ts`). Supprimer le compte efface ses temps.
  Un appel au Worker est limité à 50 requêtes D1 sur le plan gratuit : deux par temps (l'écrire, compter ses rangs),
  dix temps par envoi.
- **Envoi** : à l'arrivée, avec un vrai trainer (`app/segment-records.ts`) ; hors ligne, les temps attendent sur
  l'appareil (`infra/storage/segment-outbox.ts`) et partent au retour du réseau ou à la sortie suivante.
- Les références sont prises au départ : un record battu pendant l'effort ne les change pas.
- Au vélodrome, le tour suivant reprend le classement rechargé après l'arrivée.
- Fenêtre d'ordinateur basse (760 px et moins) : la carte se tasse, l'encart ne descend pas sur le bandeau du bas.
- Un visiteur ou un appareil hors ligne n'a que le chrono.

## Maillots des records (compte connecté)

- **Qui** : le détenteur d'au moins un record du jour en montée porte le maillot à pois rouges, en sprint le vert ; les deux,
  le vert (`domain/segments/jerseys.ts`). Il part quand le record est battu ou a plus de 24 h.
- **Où** : partout où le coureur est dessiné à vélo (sa route, chez les autres, garage, portrait), à la place du maillot
  choisi ou du haut d'une combinaison, **seulement si le détenteur a choisi de le porter**. Sans ce choix, il garde sa
  tenue. Le choix se fait au vestiaire (vélo, Maillot), où le maillot détenu est une case parmi les autres ; prendre un
  autre maillot, ou l'origine, le range. Il est retenu dans la tenue (`record-choice`), donc suivi par le compte et lu chez les
  autres. Il ne change rien à la physique ; à pied, la tenue ne change pas.
- **Sur le segment** : qui détient le record du jour d'une montée ou d'un sprint enfile son maillot au départ du chrono,
  même sans l'avoir choisi, et retrouve sa tenue à la sortie (`app/segment-jersey.ts`). La tenue annoncée à la salle le dit
  (`record-choice` : `polka` ou `green`), les autres le voient.
- **Les autres** : la page ne décide du maillot de personne. La salle relit les records du jour (`dayBests`, `server/room.ts`)
  à une arrivée, quand une page signale un temps envoyé (au plus toutes les 5 s) et toutes les 60 s tant qu'on roule, et ne
  diffuse que les changements (`jerseys`). Neuve ou réveillée, elle n'en dit rien tant qu'elle n'a pas lu la base.
- **Le sien** : lu sur `GET /api/segments` à la connexion, au départ d'une sortie, après un temps envoyé et toutes les
  10 min (`app/record-jersey.ts`), et dès que la salle en dit un autre. En roulant, seule la route se rhabille : le
  portrait et le garage suivent à la fin. Le résultat d'un record du jour l'annonce.
- **Dessin** : les pois sont posés par la matière du coureur d'après sa position sur le buste à la pose de liaison
  (`render/core/region-material.ts`) : sans texture, sur les modèles allégés aussi.

## Quand un temps ne compte pas

En sortie de groupe (balade comprise), en suivant quelqu'un, en séance de groupe à l'allure imposée, et pendant un palier
en roue libre : le segment ne s'annonce pas, ou s'abandonne. Pause, arrêt, saut sur le trajet ou changement de route
l'abandonnent aussi. La course à pied n'a pas de segments.

## Hall of fame (compte connecté)

Ouvert depuis l'accueil : au garage, l'étage du haut de la vitrine (les deux maillots, un podium, sa plaque) ou « Records »
au menu ; avec l'ancien menu, la pastille du podium. En tête, qui porte chaque
maillot en ce moment ; dessous, les segments rangés par parcours (chiffres et record du jour) et, pour le segment choisi,
les dix meilleurs temps de tous les temps (un par coureur, avec la date, sa ligne marquée) — jamais le poids ni la puissance
des autres. Un visiteur est invité à se connecter ; sans réponse du serveur, « Réessayer ». La fenêtre
(`src/ui/segments/`, `src/app/hall-of-fame.ts`) n'est chargée qu'à sa première ouverture et se ferme par la croix, Échap ou
un changement d'écran. Sur téléphone, seul le maillot nomme chaque porteur.
