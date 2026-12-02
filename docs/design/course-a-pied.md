# Course à pied : le modèle du coureur

Première pierre de la course à pied (seconde vague de [l'analyse technique](../analyse-technique.md#course-à-pied-seconde-vague)) : le modèle du coureur, dans `src/domain/run/`. Pur, sans DOM ni horloge, testé ; rien n'est encore branché à l'écran, aux capteurs ni à la vue 3D.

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

## La suite

1. **Capteurs** : décoder FTMS Treadmill Data (0x2ACD : vitesse, inclinaison, distance) et RSC (0x2A53 : vitesse, cadence) dans `infra/sensors/protocols/`. Attention à la cadence RSC : certains capteurs envoient des foulées par minute, pas des pas.
2. **Réglages** : taille et allure au seuil sur la fiche du coureur, synchronisées avec le compte comme la FTP.
3. **Session** : un `RunSession` (ou une `RideSession` qui accepte l'un ou l'autre modèle) qui fait avancer `Run` au rythme des mesures.
4. **Avatar** : poses de course et de marche indexées sur `gaitPhase`, sans vélo.
5. **Tapis qui suit le relief** : consigne d'inclinaison FTMS (Set Target Inclination), désactivée par défaut et soumise à confirmation.
6. **Séances** : paliers en allure (% de l'allure au seuil) à côté des paliers en puissance.
