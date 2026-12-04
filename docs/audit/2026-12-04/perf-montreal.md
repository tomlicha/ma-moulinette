# GP de Montréal très lent sur ordinateur portable (4 décembre 2026)

Signalé par Tom sur son ordinateur (Dell Precision 5540, Intel UHD 630 et NVIDIA T1000, 1920 × 1080). Les enseignements durables et la suite sont dans [docs/performance.md](../../performance.md) ; ici, l'enquête et ses chiffres. Base : `main` à `91a3971`.

## Constats

Banc de la sortie, Intel (la puce que Windows donne au navigateur), 1920 × 960.

- Montréal : environ 14 images par seconde ; Col des Érables : 45. Sur la NVIDIA : 124.
- Au même point (100 m), les trois parcours sur vraies routes sont lents, les trois parcours inventés rapides, alors que Montréal dessine **moins** d'objets que le Col.
- Le coût suit le nombre de pixels : 61 ms par image en 1920 × 960, 36 en 1280 × 640, 24 en 960 × 480, 14 en 320 × 160.
- La vue préparée pour le Col devient lente dès qu'on y pose le cycliste à Montréal, et l'inverse reste rapide : la position seule compte.
- Horodatage des passes sur la puce : la scène vue par la caméra prend 56 ms à Montréal contre 25 au Col ; ombres 0,5 ms, sortie 1 ms.

### Cause 1, corrigée : le relief lointain dessiné en premier

Dessin par dessin, un seul maillage coûtait 33 ms à lui seul (24 ms pour la passe sans lui) : le relief lointain, 129 000 triangles couvrant tout le réseau. Sa sphère englobante a un rayon de 19 km et son centre est à 9 km de la caméra, derrière elle (« z de tri » −8076) : three.js le classait devant tout le reste. Le dessiner après les autres ramenait la passe de 57 à 30 ms.

### Cause 2, identifiée, non corrigée : le matériau à roche des vraies montagnes

À Tremblant, le relief lointain est déjà devant la caméra, donc dessiné en dernier : la correction n'y change presque rien. À Tremblant comme à l'Alpe, le premier morceau de relief proche qui couvre l'écran (3 000 triangles) coûte à lui seul 17 à 19 ms. Avec le matériau sans roche à la place (essai jetable) :

| À l'arrêt à 100 m (images par seconde) | Tel quel (avec la correction 1) | Sol sans roche |
|---|---|---|
| Mont-Tremblant | 23 | 41 |
| Alpe d'Huez | 20 | 51 |
| GP de Montréal | 35 | 42 |
| Col des Érables | 49 | 46 |

### Non expliqué

Des gels d'environ 1 s reviennent en roulant, le fil principal attendant le processus graphique.

## Correction

`BACKDROP_RENDER_ORDER` et `GROUND_PLANE_RENDER_ORDER` : le relief lointain puis le sol de fond se dessinent après les objets ordinaires (`render/world/terrain.ts`, `world.ts`). Image inchangée à l'œil.

| Images par seconde (Intel) | Avant | Après |
|---|---|---|
| Montréal, 60 s en roulant, 1920 × 960 | 15 | 28 |
| Montréal, à l'arrêt à 100 m | 17 | 38 |
| Montréal, à l'arrêt à 3, 7 et 11 km | 14 à 20 | 23 à 32 |
| Montréal, 30 s, WebGL2 | 16 | 29 |
| Montréal, 30 s, profil mobile 915 × 412 | 46 | 66 |
| Tremblant, 60 s en roulant | 17 | 19 |
| Col des Érables, 60 s en roulant | 38 | 40 |

Sur la NVIDIA, Montréal en roulant : 124 → 175.

**Non mesuré** : Mac, vrai Pixel 9, iPhone, iPad.

## Outil ajouté

`gpu=1` dans le banc (`tools/perf/gpu-passes.ts`) : temps de chaque passe sur la puce, paliers des premiers dessins, puis les dessins suspects seuls et sans eux. C'est ce qui a tranché, après des masquages par partie du monde qui ne montraient rien.
