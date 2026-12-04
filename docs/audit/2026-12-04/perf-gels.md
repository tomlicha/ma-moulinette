# Gels en roulant (4 décembre 2026)

Suite de [perf-sol-roche.md](perf-sol-roche.md). Les enseignements durables et la suite sont dans [docs/performance.md](../../performance.md).

## Deux sortes de gels

**Ceux du banc.** Sans synchronisation verticale, certains passages montraient une image figée de 0,5 à 1 s toutes les 2 s (33 à 42 par minute, environ 19,5 s sur 60), jamais à l'arrêt, d'un itinéraire et d'un passage à l'autre. Avec `VSYNC=1`, avec ou sans fenêtre, ils disparaissent. Mécanisme inconnu. Les p99 « en roulant » des deux audits précédents en venaient en partie.

**Ceux du jeu.** Avec `VSYNC=1`, restent des images de 0,1 à 0,35 s. Une partie coïncide avec la compilation d'un bloc d'un programme graphique, à la première apparition d'un objet : arches et panneaux des lieux, bords de route, domaine skiable, route du ciel. `compileAsync`, appelé avant la première image, ne prépare que ce qui est affiché et dans le champ.

## Correction

Une fois le décor lointain construit, `compileRest` (`render/core/precompile.ts`) prépare un objet par forme de programme, du plus proche au plus lointain, un toutes les 30 ms au moins. L'objet est rendu visible le temps de l'appel, pendant lequel three.js dresse sa liste ; l'image dessinée ne change pas.

Coût : 91 objets, 12 à 35 Mio de mémoire graphique en plus, terminé 6 à 14 s après la première image.

## Mesures

Banc de la sortie, Intel UHD 630, Chrome sans fenêtre, WebGPU, qualité haute, 1920 × 960 sauf mention, `VSYNC=1`. Images de plus de 100 ms, avant → après ; images par seconde inchangées.

| Cas | Images de plus de 100 ms (total · pire) |
|---|---|
| Montréal, 60 s | 4 (0,6 s · 217 ms) → 0 (un seul tour) |
| Tremblant, 60 s, tour 1 | 4 (0,7 s · 233 ms) → 3 (0,6 s · 400 ms) |
| tour 2 | 21 (3,8 s · 417 ms) → 13 (2,1 s · 267 ms) |
| tour 3 | 4 (0,9 s · 317 ms) → 16 (2,9 s · 333 ms) |
| tour 4 | 10 (1,8 s · 383 ms) → 7 (1,1 s · 350 ms) |
| tour 5 | 23 (4,2 s · 517 ms) → 10 (1,5 s · 233 ms) |
| Alpe, 90 s, trois tours | 12 · 11 · 11 → 9 · 4 · 10 |
| Alpe, 60 s, trois tours | 0 · 0 · 2 → 1 · 4 · 3 |
| Col (témoin) | 0 → 0 |
| WebGL2 : Montréal · Tremblant | 7 · 5 → 6 · 2 |
| Profil mobile 915 × 412, Montréal | 1 → 0 |

Compilations d'un bloc en route : Montréal 9 → 0, Tremblant 10 → 4 ou 5, Alpe 2 → 0, profil mobile 8 → 0.

**Longs gels isolés.** Dans une première série, trois images de 0,6 à 0,8 s ne sont apparues qu'avec la correction (deux à Tremblant, une à l'Alpe). Les cinq tours alternés au Tremblant n'en montrent aucune avec elle (pire : 400 ms), et la pire image est sans elle (517 ms). Rien ne les rattache à la correction ; leur cause n'est pas connue.

**Lecture.** Les compilations en route disparaissent presque toutes, c'est mesuré à chaque passage. L'effet sur le nombre de gels est net à Montréal, faible et noyé dans la dispersion à Tremblant et à l'Alpe, où l'essentiel des gels a une autre cause.

**Non mesuré** : carte NVIDIA, Mac, vrai Pixel 9, iPhone, iPad.
