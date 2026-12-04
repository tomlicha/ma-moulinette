# Mont-Tremblant et Alpe d'Huez : le matériau à roche (4 décembre 2026)

Suite de [perf-montreal.md](perf-montreal.md), cause 2. Les enseignements durables et la suite sont dans [docs/performance.md](../../performance.md). Base : la correction de l'ordre de dessin (`perf-montreal`).

## Constat

Dans une région réelle, tout le sol prenait le matériau à roche, qui calcule jusqu'à huit bruits `mx_noise_*` par pixel, même sur un pré sans paroi. Or très peu de triangles peuvent en montrer (morceaux à moins de 450 m du cycliste) :

| Lieu | Triangles qui peuvent montrer de la roche |
|---|---|
| Mont-Tremblant, départ | 22 sur 47 100 |
| Mont-Tremblant, 20 km | 0 sur 47 100 |
| GP de Montréal, 100 m, 3 et 7 km | 0 |
| Alpe d'Huez, 100 m | 0 sur 58 100 |
| Alpe d'Huez, 3 km | 24 300 sur 88 600 |
| Alpe d'Huez, 8 km | 22 400 sur 86 000 |
| Relief lointain, tout le réseau | 6 400 sur 129 000 |

## Correction

Le processeur range les triangles de chaque morceau et du relief lointain en deux groupes (`groupByRock`, `render/world/rock-walls.ts`) : à roche ceux d'une vraie montagne dont un sommet porte une marque de paroi ou dépasse 41° (`rockFreeNy` : seuil de la roche, éboulis, amplitude des bruits et fondu), au pré tous les autres. Sur ces derniers, le matériau à roche rendait exactement le pré : l'image ne change pas. Captures comparées à l'œil à l'Alpe (3 et 8 km, parois comprises) et à Tremblant (3 km).

## Mesures

Banc de la sortie, Intel UHD 630, Chrome sans fenêtre, WebGPU, qualité haute, 1920 × 960 sauf mention.

| Images par seconde | Avant | Après |
|---|---|---|
| Tremblant, à l'arrêt 100 m · 3 km | 21 · 22 | 43 · 40 |
| Alpe, à l'arrêt 100 m · 3 km · 8 km | 21 · 24 · 29 | 50 · 27 · 38 |
| Montréal, à l'arrêt 100 m · 3 km · 11 km | 33 · 31 · 23 | 42 · 47 · 35 |
| Tremblant, 60 s en roulant | 19 | 37 |
| Alpe, 60 s en roulant | 20 | 33 |
| Montréal, 60 s en roulant | 26 | 33 |
| WebGL2, 30 s : Tremblant · Alpe · Montréal | 20 · 21 · 29 | 39 · 36 · 36 |
| Profil mobile 915 × 412, 30 s : Tremblant · Alpe · Montréal | 48 · 55 · 63 | 75 · 81 · 77 |

Appels de dessin : une cinquantaine de plus au pied des parois de l'Alpe (177 → 228 à 3 km), pas de changement notable ailleurs.

**Col des Érables (témoin, sans roche)** : en roulant, trois tours alternés, 39 · 39 · 39 avant, 39 · 39 · 46 après. À l'arrêt à 3 km, 42 à 47 avant (cinq passages), 40 à 46 après : les plages se recouvrent, un écart d'environ 2 images n'est ni confirmé ni exclu.

**Non mesuré** : carte NVIDIA, Mac, vrai Pixel 9, iPhone, iPad.
