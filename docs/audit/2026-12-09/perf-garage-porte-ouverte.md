# Le garage porte ouverte : mesures (9 décembre 2026)

Base : `origin/main` à `fd61b65`, comparée à la branche `garage-porte-ouverte`. Machine : Intel UHD 630, Chrome sans fenêtre, 1920 × 960, `PAGE=garage-bench`. Avant et après mesurés dans la même série, en alternant ; les démarrages sont la médiane des passages à chaud (le premier de chaque série, à froid, écarté).

| Mesure | `main` | Branche |
|---|---|---|
| Démarrage à chaud, WebGPU | 375 à 399 ms | 366 à 402 ms |
| Démarrage à chaud, WebGL2 | 435 à 480 ms | 466 à 480 ms |
| Démarrage à froid, WebGPU | 1 955 à 1 975 ms | 1 900 à 1 942 ms |
| Maillages de la pièce | 35 | 20 |
| Appels de dessin au repos | 61 | 48 |
| Appels de dessin, porte et amis | 105 | 69 |
| Triangles au repos | 154 537 | 176 945 (+15 %) |
| Triangles, porte et amis | 386 723 | 436 265 (+13 %) |

## Constat corrigé

La porte levée au repos fait préparer le dehors avant la première image. En WebGL2, le démarrage dépassait alors celui de `main` de 17 % (525 contre 448 ms), presque tout à la précompilation.

| Cause, vérifiée en retirant les pièces une à une | Correctif |
|---|---|
| Quatre voiles transparents (verrière, tache de soleil, ombres de contact, brume), chacun son programme graphique | Une seule sorte de matière (`garage-veil.ts`) : couleur et transparence aux sommets ; les ombres de contact n'ont plus d'image |
| Voiles à deux faces dessinés en deux passes (52 appels au lieu de 48) | `forceSinglePass` |

Après correction : 473 contre 457 ms (+4 %).

## Non mesuré, reste à faire

- Téléphones réels (Pixel 9, iPhone, iPad) et WebKit : ni les temps, ni l'aspect.
- Le départ vers la route sur un appareil : vérifié en images dans Chrome seulement.
