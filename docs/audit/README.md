# Audits

Ce que les enquêtes de performance ont appris, et ce qui reste à faire : [docs/performance.md](../performance.md).

Un dossier par audit, daté, jamais réécrit : on compare d'un audit à l'autre.

| Date | Commit | Performance (ordi / mobile) | Accessibilité | SEO | Rapport |
|---|---|---|---|---|---|
| 16 novembre 2026 | `6b48683` | 33 / 28 | 100 (accueil) | 75 | [2026-11-16/rapport.md](2026-11-16/rapport.md) ; suivi : [réactivité du démarrage](2026-11-16/mesure-demarrage.md), [état du plan d'action](2026-11-16/suivi.md) |
| 17 novembre 2026 (iPad) | `7e9c992` | — | 0 violation axe (paysage) | — | [2026-11-17/ipad.md](2026-11-17/ipad.md) ; suivi : [corrections](2026-11-17/ipad-suivi.md) |
| 3 décembre 2026 (téléphone) | `2193261` | sortie : 20–27 → 41–46 i/s à Tremblant (Intel, profil mobile) | — | — | [2026-12-03/perf-telephone.md](2026-12-03/perf-telephone.md) |
| 4 décembre 2026 (GP de Montréal) | `91a3971` | sortie : 15 → 28 i/s à Montréal (Intel, ordinateur) | — | — | [2026-12-04/perf-montreal.md](2026-12-04/perf-montreal.md) |
| 4 décembre 2026 (sol des vraies routes) | `b4d404b` | sortie : 19 → 37 i/s à Tremblant, 20 → 33 à l'Alpe (Intel, ordinateur) | — | — | [2026-12-04/perf-sol-roche.md](2026-12-04/perf-sol-roche.md) |
| 4 décembre 2026 (gels en roulant) | `eb66f3b` | compilations d’un bloc en route : 9 → 0 à Montréal, 10 → 4 ou 5 à Tremblant (Intel, ordinateur) | — | — | [2026-12-04/perf-gels.md](2026-12-04/perf-gels.md) |
| 5 décembre 2026 (garage) | `0ea8bcb` | garage : 209 → 61 appels de dessin, à l'écran en 4,9–5,3 s au lieu de 5,6–6,2 (appareil lent simulé) | — | — | [2026-12-05/perf-garage.md](2026-12-05/perf-garage.md) |
| 6 décembre 2026 (cartes) | `7c8b437` | Alpe d'Huez : 34 → 25 ms par image à 5,9 km, WebGL2 28 → 40 i/s ; Col et Montréal inchangés (Intel, ordinateur) | — | — | [2026-12-06/perf-cartes.md](2026-12-06/perf-cartes.md) |
| 9 décembre 2026 (garage porte ouverte) | `915c795` | garage : 61 → 48 appels de dessin, démarrage à chaud égal (WebGPU), +4 % (WebGL2) | — | — | [2026-12-09/perf-garage-porte-ouverte.md](2026-12-09/perf-garage-porte-ouverte.md) |
| 12 décembre 2026 (garage, monde derrière la porte) | `869b846` | accueil : 17–23 → 52–53 i/s en marche, puce au repos 87–97 → 26–46 % (Intel, ordinateur) | — | — | [2026-12-12/perf-garage-monde-porte.md](2026-12-12/perf-garage-monde-porte.md) |
| 19 décembre 2026 (mobile) | `bf7015d`, `534ffce` | Pixel 9 : sortie à 30 i/s (processeur), +14 à +27 % depuis le 17/12 ; garage à l’écran en 2,3 s puis 47 s d’à-coups | — | — | [2026-12-19/perf-mobile.md](2026-12-19/perf-mobile.md) |
| 22 décembre 2026 (garage → sortie) | `6cd553f` | préparation du monde derrière le garage (ordinateur ralenti ×4) : plus longue tâche 1,7–2,3 s → 0,6 s, tâches > 500 ms 9–10 → 1 ; `nearestRoad` ×2,5 | — | — | [2026-12-22/perf-garage-sortie.md](2026-12-22/perf-garage-sortie.md) |
| 23 décembre 2026 (cabines célestes) | branche des cabines, contre `ec72100` | pendant le trajet, rendu logiciel : +5 à +10 % de durée d'image après correction (+20 à +40 % avant) | — | — | [2026-12-23/perf-cabines.md](2026-12-23/perf-cabines.md) |
| 25 décembre 2026 (montagnes) | `5ddaa3f` | vue 3D : mêmes triangles, 1 appel de dessin de moins ; image 7 à 21 % plus courte en rendu logiciel (non mesuré sur appareil) | — | — | [2026-12-25/montagnes-coherentes.md](2026-12-25/montagnes-coherentes.md) |

Chaque dossier contient `rapport.md` (constats et plan d'action), `captures/` (écrans par format) et `lighthouse/` (rapports HTML complets).

Pour refaire un audit : [tools/audit/README.md](../../tools/audit/README.md). Créer un nouveau dossier daté et ajouter une ligne à ce tableau.

Convention : sur iPhone, l'app est toujours lancée en plein écran (depuis l'écran d'accueil, sans barres Safari). Les mesures iPhone se font à la taille plein écran (iPhone 13 : 844 × 390 en paysage).
