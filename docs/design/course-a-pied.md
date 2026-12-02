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

Le garage a un interrupteur « Vélo · Course à pied » : côté course, les affiches Tapis, Capteur de foulée et Cardio ([accueil-appareils.md](accueil-appareils.md#course-à-pied)). `DeviceManager` porte les rôles `treadmill` et `footpod` (connexion, appareils connus, reconnexion au lancement) et branche leurs mesures sur `RunSensors`. Proposé en développement et sur le compte du propriétaire tant que la course n'est pas jouable.

## La suite

1. **Étalonnage guidé** du capteur de foulée, et accord du coureur pour que le tapis suive le relief, sur l'affiche du tapis.
2. **Réglages** : taille et allure au seuil sur la fiche du coureur, synchronisées avec le compte comme la FTP.
3. **Session** : un `RunSession` (ou une `RideSession` qui accepte l'un ou l'autre modèle) qui fait avancer `Run` au rythme des mesures.
4. **Avatar** : poses de course et de marche indexées sur `gaitPhase`, sans vélo.
5. **Tapis qui suit le relief** : consigne d'inclinaison FTMS (Set Target Inclination), désactivée par défaut et soumise à confirmation.
6. **Séances** : paliers en allure (% de l'allure au seuil) à côté des paliers en puissance.
