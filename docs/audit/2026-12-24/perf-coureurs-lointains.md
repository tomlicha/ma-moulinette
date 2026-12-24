# Les coureurs à pied lointains (24 décembre 2026)

Constat : `runner.glb` (62 900 triangles) était dessiné en entier pour chacun des 16 coureurs, à chaque passe. Règle retenue et chiffres : [docs/performance.md](../../performance.md), « Les coureurs à pied lointains ».

## Essais

Triangles d'un coureur homme ; casquette jugée sur captures.

| Réglage | Triangles | Résultat |
|---|---|---|
| Complet | 62 918 | référence |
| Celui du cycliste (15 %, erreur 0,02) | 9 435 | cheveux au travers de la casquette |
| Erreur permise 0,005 | 9 435 | rien de changé |
| Poids de la zone 4 | 9 437 | rien de changé |
| 15 %, casquette verrouillée | 9 428 | casquette entière, col et nuque découpés |
| **20 %, casquette verrouillée** | **12 569** | **retenu** |
| 20 % sans verrou | 12 583 | non retenu : vu seulement de loin |
| 25 % | 15 728 | non retenu : plus lourd |

## Non mesuré

Cadence, temps d'image et liaison des programmes avec une carte graphique ; aucun appareil réel. Les captures sont faites en rendu logiciel (SwiftShader, WebGL2).
