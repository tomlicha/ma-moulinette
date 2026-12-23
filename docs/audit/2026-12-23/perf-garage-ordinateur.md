# Le garage avec l'ordinateur du « trajet » et son coin bureau (23 décembre 2026)

`main` `aeaefd9` contre la branche `claude/ordinateur-le-trajet` : écran 3D élargi, trajet en miniature, coin bureau redessiné.

## En bref

| | `main` | Branche |
|---|---|---|
| Appels de dessin au repos (porte levée, avec les amis) | 43 (64) | 43 (64), inchangés |
| Triangles au repos | 129 679 | 132 460 (+2 781, +2 %) |
| Image au repos, médiane (2 tours) | 2,5 · 3,1 ms | 2,8 · 2,9 ms |
| Image en marchant, médiane | 2,1 · 2,1 ms | 2,0 · 2,0 ms |
| Image à l'écriture au tableau, médiane | 1,8 · 1,9 ms | 1,9 · 1,8 ms |
| Porte qui s'ouvre, médiane | 2,6 · 2,5 ms | 2,5 · 2,4 ms |
| Porte qui s'ouvre, pire image | 336 · 385 ms | 309 · 360 ms |
| Première image (depuis la création de la vue) | 1 303 · 1 540 ms | 1 374 · 1 502 ms |

Aucun écart au-delà de la variation d'un tour à l'autre. La pire image à l'ouverture de la porte est la même qu'avant : elle ne vient pas de ce changement.

## Méthode

`PAGE=garage-bench node tools/perf/run-bench.mjs "frames=20&webgl=1" 1 960 480`, deux tours en alternant `main` (second worktree) et la branche, `GPU=soft` : **rendu logiciel** (SwiftShader, WebGL2), conteneur sans carte graphique. Les durées ne valent que pour comparer les deux colonnes.

Au passage, le banc ne finissait plus sur la branche : il appelait l'ancienne signature de `setScreen`. Corrigé (`tools/perf/garage-bench.ts`).

## Non mesuré

- Rien sur un appareil réel (Pixel 9, iPhone, iPad), ni en WebGPU, ni sur une carte graphique.
- Le zoom vers l'écran n'a pas de geste dans le banc : c'est un déplacement de caméra, sans objet créé ni texture repeinte.
