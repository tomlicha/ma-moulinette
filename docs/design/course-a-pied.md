# Course à pied : le modèle du coureur

Première pierre de la course à pied (seconde vague de [l'analyse technique](../analyse-technique.md#course-à-pied-seconde-vague)) : le modèle du coureur, dans `src/domain/run/`. Pur, sans DOM ni horloge, testé ; les capteurs sont lus (voir « Les capteurs ») ; rien n'est encore branché à l'écran ni à la vue 3D.

## Le principe : la bande impose la vitesse

À vélo, la simulation calcule la vitesse d'après la puissance et les résistances (`domain/sim/physics.ts`). En course, c'est l'inverse : **la bande du tapis, ou le capteur de foulée, donne la vitesse** et la simulation la reporte sur le parcours. Aucune résistance à simuler.

- Une côte du monde **ne ralentit pas** le coureur : sa bande tourne à la même vitesse. Elle ne se sent que si le tapis suit le relief.
- L'effort (énergie, puissance, allure ajustée) se calcule sur **l'inclinaison réelle de la bande** (`inclinePct`), pas sur la pente du monde. Sans inclinaison connue (capteur de foulée, tapis muet), la bande est supposée à plat.
- La vitesse du monde rejoint la mesure avec une accélération bornée (2 m/s², freinage 3 m/s²) : ni la bande qui change d'allure, ni les sauts d'un capteur de foulée ne font de saccades. Au-delà de 43 km/h, la mesure est écartée.

## Les pièces

| Fichier | Rôle |
|---|---|
| `runner-params.ts` | `RunnerParams` : masse (sans vélo), taille, allure au seuil (l'équivalent de la FTP). Bornes et `normalizeRunner`. |
| `pace.ts` | Allure en s/km ↔ vitesse ; écriture « 4:35 » ; lecture de « 4:35 », « 4'35 », « 4.35 », « 5 ». Pas d'allure sous 0,3 m/s. |
| `energetics.ts` | Coût de la course et de la marche selon la pente (Minetti 2002, J/kg/m, borné à ±45 %) ; énergie dépensée ; allure ajustée à la pente ; puissance de course estimée. |
| `stride.ts` | Marche ou course (nombre de Froude, avec écart pour ne pas hésiter) ; cadence estimée quand aucun capteur ne la donne ; longueur de pas. |
| `pace-zones.ts` | Six zones d'allure rapportées à la **vitesse** au seuil, et leurs bornes en allures. |
| `calibration.ts` | Facteur d'étalonnage du capteur de foulée d'après une distance connue (au moins 200 m, ±20 % au plus). |
| `run.ts` | `Run`, le pendant de `Ride` : pas fixe de 50 ms, parcours (`Course`), ascenseurs ; rend un `RunSnapshot`. |

## Ce que rend `Run`

`RunSnapshot` prolonge `RideSnapshot` (vitesse, distance, pente, altitude, temps, ascenseur) : ce qui lit une sortie à vélo (HUD, enregistrement, salle) sait déjà en lire l'essentiel. En plus :

- `paceSPerKm`, `gradeAdjustedPaceSPerKm` : allure et allure ajustée à la pente de la bande, absentes à l'arrêt ;
- `gait` (`stand`, `walk`, `run`), `cadenceSpm` (pas par minute), `cadenceEstimated`, `stepLengthM` ;
- `gaitPhase` : avancement dans le cycle de foulée (deux pas), de 0 à 1, sur lequel l'avatar s'animera comme le cycliste sur l'angle des manivelles ;
- `powerW` : puissance estimée ; `energyKcal` : énergie nette dépensée depuis le départ.

## Repères chiffrés

| | Valeur |
|---|---|
| Coût de la course à plat | 3,6 J/kg/m, soit environ 0,9 kcal par kg et par km |
| Coût de la marche à plat | 2,5 J/kg/m |
| Allure ajustée | 3 m/s à +5 % valent environ 3,9 m/s à plat |
| Puissance estimée | 70 kg à 4 m/s à plat : 280 W (échelle des capteurs de foulée) |
| Passage à la course | Froude 0,5 : 7,7 km/h pour 1,75 m ; retour à la marche à 0,4 (6,8 km/h) |
| Cadence estimée | 115 pas/min en marchant à 5 km/h, 170 en courant à 12 km/h, 180 à 18 km/h |
| Zones (fraction de la vitesse au seuil) | Récupération < 0,78 ≤ Endurance < 0,88 ≤ Tempo < 0,95 ≤ Seuil < 1,02 ≤ VO2max < 1,10 ≤ Vitesse |

## Les capteurs

Dans `src/infra/sensors/` : deux appareils, `Treadmill` et `Footpod` (sur le socle `GattDevice` : reconnexion, retour au lancement, pont natif iOS), et `RunSensors`, qui les fusionne en une lecture que `Run.advance` prend telle quelle. `SimulatedTreadmill` sert au développement.

### Ce qui est couvert

| Famille | Protocole | Appareils | Ce qu'on lit |
|---|---|---|---|
| Tapis FTMS | Fitness Machine 0x1826, Treadmill Data 0x2ACD | La norme depuis 2020 : Horizon, Sole, Technogym, Life Fitness, Matrix, Bowflex, WalkingPad Z1/C2, Xiaomi, Merach, UREVO, Sperax… | vitesse, distance, inclinaison, cardio ; consigne d'inclinaison si le tapis la prend |
| WalkingPad | KingSmith 0xFE00 (propriétaire) | WalkingPad A1, R1, R2, C1, P1 et dérivés | vitesse, distance, pas → cadence |
| Tapis « RSC » | Running Speed and Cadence 0x1814 | Tapis et boîtiers qui se font passer pour un capteur de foulée (TreadSpan, adaptateurs) | vitesse, cadence |
| Capteur de foulée | RSC 0x1814 | Stryd, Polar Stride, Zwift RunPod, Milestone, COROS POD 2, NURVV, RunScribe | vitesse, cadence, distance |
| Ceinture qui mesure la course | RSC 0x1814 | Garmin HRM-Pro / Pro Plus / HRM-Fit / HRM 600, Wahoo TICKR X | vitesse, cadence (le cardio passe par la ceinture cardio, à part) |
| Puissance de course | Cycling Power 0x1818 | Stryd | puissance en W |

Le sélecteur Bluetooth montre les appareils par service **et** par préfixe de nom, car certains n'annoncent pas leur service avant la connexion. À la connexion, le tapis essaie FTMS, puis WalkingPad, puis RSC. Un appareil qui ne parle aucun de ces protocoles est refusé avec un message clair (un home trainer FTMS, par exemple, n'a pas de Treadmill Data).

### Robustesse

- **Trames coupées** : des tapis annoncent un champ sans l'envoyer. On garde ce qui a été lu au lieu de jeter la mesure.
- **Foulées ou pas** : la norme RSC parle de pas, mais certains capteurs comptent des foulées (85 au lieu de 170). Une cadence trop basse pour l'allure (moins de 125 en courant, de 75 en marchant) est doublée.
- **Les deux à la fois** : le capteur de foulée prime pour la vitesse, la cadence et la puissance, car il mesure le coureur et la bande d'un tapis dérive souvent. Sa vitesse est corrigée par le facteur d'étalonnage. L'inclinaison vient du tapis seul. Un capteur muet depuis 3 s cède la place à l'autre ; sans aucune mesure fraîche, la vitesse retombe à 0.
- **Inclinaison pilotée** : `Treadmill.setIncline` est refusée tant que `allowInclineControl(true)` n'a pas été appelé (après l'accord du coureur), et la consigne est bornée à la plage du tapis.

### Hors de portée

- **Capteurs ANT+ seulement** (ancien Garmin Foot Pod, Running Dynamics Pod) : un navigateur ne parle pas ANT+.
- **Tapis fermés** : Peloton Tread et iFit sans FTMS ne publient rien ; Echelon Stride et Domyos ont des protocoles propres non documentés. À ajouter un par un, avec un appareil sous la main.
- **WalkingPad** : le format vient d'une bibliothèque libre (ph4-walkingpad), pas d'un essai sur l'appareil. À vérifier sur un vrai WalkingPad.

## L'écran Appareils

Le garage a un interrupteur « Vélo · Course à pied » : côté course, les affiches Tapis, Capteur de foulée et Cardio ([accueil-appareils.md](accueil-appareils.md#course-à-pied)). `DeviceManager` porte les rôles `treadmill` et `footpod` (connexion, appareils connus, reconnexion au lancement) et branche leurs mesures sur `RunSensors`. Proposé à tous depuis le 2 décembre 2026.

## L'étalonnage du capteur de foulée

Un capteur de foulée et un tapis ne disent pas la même allure (Stryd à 5:15–5:20 pour un tapis à 5:00, soit 5 à 7 %). **Aucun coefficient connu ne vaut pour un modèle** : l'écart dépend du tapis (son affichage est souvent optimiste) autant que du capteur. Stryd conseille de ne rien corriger si l'on cherche la vérité du capteur ; le coureur qui veut coller à sa référence le règle lui-même.

Sur l'affiche du capteur, « Étalonner » : l'allure affichée ici et celle de la référence au même moment, ou le coefficient (0,800 à 1,200). Il est gardé **sur l'appareil, par nom de capteur** (`app/footpod-calibration.ts`), et ne corrige que la vitesse du capteur.

### L'étalonnage de fin de course

Au récapitulatif d'une course arrêtée (au moins 200 m), « Étalonner » ouvre une feuille : le coureur donne la **distance réellement courue** (piste, boucle mesurée, affichage du tapis), proposée à la distance comptée. Elle suspend l'envoi automatique, comme la saisie du nom.

- **`RunCalibrator`** (`app/run-calibrator.ts`) : rapport réel / compté (`calibrationFactor`, ±20 % au plus) ; les échantillons de la course (ceux de l'enregistrement, que partage la sortie figée) voient leur distance et leur vitesse corrigées, donc le bilan, le FIT et l'envoi partent justes.
- **Coefficient du profil** : le nouveau coefficient est `ancien × rapport` (la distance enregistrée portait déjà l'ancien), borné à 0,8–1,2, gardé dans `SettingsStore` (`run-calibration`) et **synchronisé avec le compte** comme la FTP et l'allure au seuil. Étalonner deux fois avec la même distance ne change plus rien.
- **Réutilisé à la course suivante** : `RunSensors` lit le coefficient à chaque lecture et corrige la vitesse du tapis **comme** celle du capteur de foulée, en plus de l'étalonnage par capteur de la section précédente.
- Scénario `runcalib` (`tools/e2e/`).

## Dans le monde virtuel

Quand le garage est en mode course, le monde montre un **coureur à pied** à la place du cycliste, et « Rouler » démarre une **course** :

- **`RunSession`** (`src/app/run-session.ts`) fait avancer `Run` toutes les 100 ms avec la lecture de `RunSensors`, compte le dénivelé, donne la zone d'allure et la part du seuil, et la puissance (celle du Stryd, sinon l'estimation). Pas de pause : sans mesure, le coureur s'arrête sur place et repart avec la bande. Elle est chargée à part, avec les pilotes, à la première course.
- **Le coureur** (`src/render/riders/runner.ts`, `run-pose.ts`) : son propre modèle, `runner.glb` (`npm run assets -- runner`), le corps du cycliste avec une **casquette** à la place du casque (les lunettes restent), des **chaussures de course** (`tools/assets/running-shoe.ts` : tige aux chaussures du vestiaire, sinon au maillot, mousse épaisse et lacets blancs, semelle d'usure et bande sombres ; les mêmes au paillasson du garage) et les mains nues, lié au squelette debout, bras écartés en A (liés le long du corps, ils restaient soudés au bassin). Chargé à la première course ; même squelette que le cycliste. Ses poses de course, de marche et d'arrêt se calculent par cinématique inverse, comme le pédalage : pied posé à la phase 0, deux pas par cycle, talon haut derrière en courant, bras opposés aux jambes, bassin qui oscille. La phase avance avec la cadence ; l'allure passe en fondu de l'arrêt à la marche et à la course.
- **Le HUD** : « Allure » en min/km à la place de la puissance, cadence en pas par minute, zone d'allure (Z1 à Z6) et « % du seuil » ; le repère de la barre de zones tombe dans la couleur de sa zone d'allure. Le point « Home trainer » devient « Tapis ».
- **« Rouler »** attend un tapis ou un capteur de foulée (« La course avance avec ton tapis ou ton capteur de foulée : connecte-le d'abord. ») ; le bouton de la sortie dit « Démarrer la course » / « Arrêter la course ».
- **Pas encore** : coureurs à pied dans la salle (les autres ne voient pas le coureur), course qui démarre sans toucher « Démarrer la course ».

## Le stade

Décidé le 24/12/2026 : une piste d'athlétisme au centre du vélodrome de Roubaix, 400 m, 4 couloirs, forme officielle (lignes droites de 84,39 m, virages de 36,5 m de rayon ; elle mord d'environ 0,8 m sur la bordure en béton). Parcours « Stade », proposé **seulement garage en course** (`CourseDef.sport`) : ni à vélo, ni dans les séances de groupe ou au calendrier, et hors des défis « boucler les parcours ». Géométrie et routes dans `domain/course/athletics-track.ts` (deux moitiés de 200 m, `surface: 'athletics'`, sans carrefour ni sortie), décor dans `render/world/athletics-infield.ts`. On court sur la ligne à 30 cm de la corde (`EdgeDef.laneM`), arrivée face à celle du vélodrome. Le terrain de rugby est à l'intérieur (66 m de large au plus). Pas d'accès à pied depuis la route, pas de chronométrage au tour. Scénario `stade` (`tools/e2e/`).

## Récapitulatif et export

Arrêter la course la **fige** et ouvre son **récapitulatif**, comme une sortie à vélo (même écran, même envoi) :

- **Enregistrement** (`RideExport`, `setSport('run')`) : chaque seconde, vitesse, distance, altitude, pas par minute, énergie du modèle, cardio de la ceinture. La **puissance n'est notée que si elle est mesurée** (Stryd) : une estimation n'a pas sa place dans un fichier d'activité. La puissance et la cadence d'un trainer resté branché sont ignorées, et son absence ne met pas la course en pause. L'enregistrement démarre **quand la personne court**, et la séance avec lui (`RunStartDetector`) : 5 s d'affilée à 5,8 km/h ou plus et, si un capteur la donne, 140 pas par minute ou plus. La marche à la maison jusqu'au tapis ne lance rien ; une marche de 2 minutes sans un arrêt lance quand même l'enregistrement (sortie en marchant, WalkingPad). Ensuite il se juge reparti sur des pas. Avec un **capteur de foulée** (entendu depuis moins d'une minute), seuls les pas qu'il mesure comptent : la bande peut tourner sous un coureur encore sur les repose-pieds. Avec le **tapis seul**, la vitesse de la bande est le seul signal.
- **Fichier FIT** : `sport: running`, `subSport: virtualActivity` (Strava en fait une « Virtual Run » ; l'envoi le redit par `sport_type=VirtualRun`, qui l'emporte sur le fichier). Cadence en **foulées par minute** (la moitié des pas, partie décimale dans `fractionalCadence`), comme les montres ; calories du modèle du coureur (coût selon la pente), pas du travail mécanique.
- **Envoi** : Strava, intervals.icu, fichier FIT et Garmin, exactement comme la sortie à vélo (compte à rebours, nouvel essai, nom).
- **Récapitulatif** (« Course terminée ») : durée, distance, **allure moyenne**, dénivelé ; vitesse, FC, cadence (pas/min), énergie (kcal), puissance si mesurée ; tuiles allure, vitesse, cadence, pas, énergie, puissance, FC moy. et max, D+ ; **courbe de vitesse** en couleur de zone d'allure avec la ligne du seuil ; temps par zone d'allure (arrêts exclus). « Reprendre la course » / « Continuer à courir », icône de coureur. Aperçu en développement : `?recap=course`.
- Les zones sont calées sur l'allure au seuil réglée sur l'écran « Zones de course » ([zones-cardiaques.md](zones-cardiaques.md#lécran--zones-de-course-)) ; 5:00 /km tant qu'elle ne l'est pas.

Scénario `run` (`tools/e2e/`) : course avec le tapis simulé, HUD en allure, marche à 5 km/h, arrêt, « Rouler » bloqué sans tapis, retour au vélo.

## Séances en allure

Décidé le 02/12/2026 : pistes **A** (paliers au temps, cible en allure, le coureur règle sa bande) **et B** (paliers à la distance) ensemble, face à C (tapis piloté par la séance, plus tard). Maquettes : [Séances en allure](https://claude.ai/artifact/59KJUfMLaNdZk8Jquov5yw).

- **Une séance a un sport** (`Workout.sport`, `SavedWorkout.sport`, `SavedBlock.sport` : absent = vélo, `run` = course). Les intensités restent des fractions, comme pour le vélo, mais d'une autre référence : la **vitesse au seuil** (1,05 = 5 % plus vite que l'allure au seuil). Elles s'écrivent en **allure** (« 4:46 /km ») et en **km/h**, la vitesse que l'on règle sur un tapis. Les zones sont les zones d'allure (`runZoneOf`). Tout l'affichage passe par l'échelle de la séance (`domain/workout/scale.ts` : `rideScale`, `runScale`).
- **Au temps ou à la distance** : un palier (`distanceM`), l'effort (`onM`) ou la récupération (`offM`) d'un intervalle peuvent se courir à la distance. Leur durée reste renseignée : c'est l'estimation à l'allure visée (`syncRunDurations`, recalculée à chaque modification), qui place le palier sur le profil et dans les décomptes. Échauffement, rampe et retour au calme restent au temps.
- **Déroulé** (`WorkoutRunner`) : un palier à la distance se termine à ses mètres, pas au temps ; `advance(dt, dM)` reçoit le temps et la distance de la course. `elapsedS` est la position dans la séance prévue (un palier à la distance compte pour sa part courue). En course, les consignes sont des vitesses (`targetSpeedMs`), intensité comprise ; jamais de watts ni d'ERG.
- **Session** (`WorkoutSession`) : une séance de course suit la course (`run`), démarre à la première foulée, se met en pause quand la bande s'arrête 3 s et repart avec elle ; arrêter la course arrête la séance. Elle ne touche pas au trainer.
- **Écran Séances** : la bibliothèque ne montre que les séances du sport du garage (et trois modèles de course : Fractionné 6 × 3 min, 5 × 1 000 m, Footing progressif) ; « Nouvelle » crée une séance de ce sport. Axe et capsules en allure, pas de 1 % (environ 3 s/km), choix « Temps · Distance » sur le profil (téléphone) et dans l'inspecteur, saisie de l'allure tapée « 4:46 » ou de la distance en mètres. Étagère de course : Échauffement, Footing, Tempo, Seuil, VMA, Vitesse, Retour au calme, par zone, vierges, Mes blocs (de course). « Courir » à la place de « Rouler ». Pas d'envoi à Garmin ni à intervals.icu (ils attendent des watts), pas de cadence cible.
- **Export .zwo** : `<sportType>run</sportType>` ; une partie à la distance garde `Duration` (l'estimation, que lit Zwift) et porte `Distance`, `OnDistance`, `OffDistance`, que relit notre lecteur.
- **Accueil** : les cartes de séance sont celles du sport du garage, effort en allure ; « avec 5 × 1 000 m · 54 min » sous le parcours (« course libre, sans consigne » sans séance). « Démarrer la séance » lance la course et la séance ; changer de sport dans le garage retire une séance de l'autre sport.
- **HUD** : à gauche, « 640 m restants » sur un palier à la distance (le temps sinon), « bande à 12,6 km/h » ; au centre, la cible en allure, l'écart en s/km (positif : trop lent), la plage à ± 2 % ; pas de pastille ERG ; « À suivre » en allures et en distances. Juste avant un changement de palier (15 s, ou 50 m sur un palier à la distance), le message de la séance annonce : « Dans 12 s : Récupération. Ralentis la bande à 8,4 km/h. »
- L'allure au seuil (écran « Zones de course », 5:00 /km par défaut) cale les allures et les durées estimées.

Scénario `run` (`tools/e2e/`) : l'écran Séances en course (modèles de course, axe en allure, « Courir »), puis « Courir » sur 5 × 1 000 m : la course part avec la séance, le HUD donne l'allure visée et la vitesse de bande ; arrêter la course arrête la séance.

## La suite

1. **Étalonnage sur une distance** (piste), en plus des deux allures, et accord du coureur pour que le tapis suive le relief, sur l'affiche du tapis.
2. **Réglages** : taille et allure au seuil sur la fiche du coureur, synchronisées avec le compte comme la FTP.
4. **Coureurs dans la salle** : publier la position du coureur à pied et dessiner les autres coureurs à pied.
5. **Tapis qui suit le relief** : consigne d'inclinaison FTMS (Set Target Inclination), désactivée par défaut et soumise à confirmation.
6. **Tapis piloté par la séance** (piste C des maquettes) : la consigne de vitesse FTMS suit les paliers, avec l'accord du coureur à chaque séance et une vitesse maximale ; désactivé par défaut.
7. **Séances de course vers Garmin et intervals.icu** (allures et distances).
