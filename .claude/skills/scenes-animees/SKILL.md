---
name: scenes-animees
description: À utiliser quand on crée, modifie ou accélère une scène animée de Ma moulinette (garage de l'accueil, vue 3D de la sortie, canevas animé), ou face à un chargement lent, une image qui se fige, des animations saccadées, un téléphone qui chauffe ou trop d'appels de dessin.
---

# Scènes animées : rendre rapide et le prouver

**Principe : un correctif de performance sans mesure avant et après, dans la même série, n'est pas fait.** L'intuition s'est trompée plusieurs fois ici (moins d'appels de dessin, image plus lente).

Les règles de rendu déjà établies sont dans `docs/performance.md` : les lire avant de toucher au rendu, les compléter après.

## Marche à suivre

1. **Mesurer `main`** dans un second worktree, puis la branche, en alternant (au moins deux tours).
2. **Nommer la cause**, puis la prouver en la supprimant seule (paramètre temporaire du banc) avant d'écrire le correctif.
3. **Corriger une cause à la fois**, test d'abord (`render/**/*.test.ts` tourne sans navigateur).
4. **Remesurer tout**, pas seulement ce qu'on visait.
5. **Comparer les images** : `tools/perf/compare-images.mjs`, en WebGPU et en `webgl=1`.
6. **Écrire** le résultat dans `docs/performance.md` et un compte rendu daté dans `docs/audit/`, y compris ce qui n'a rien donné (et retirer ce code).

## Mesurer

Serveur de dev lancé (`npx vite --port 5391`), `npm i --no-save playwright` une fois.

| Question | Commande |
|---|---|
| Garage : démarrage et gestes | `PAGE=garage-bench PORT=5391 node tools/perf/run-bench.mjs "" 3 1920 960` |
| Sortie | `PORT=5391 node tools/perf/run-bench.mjs "course=montreal&seconds=60" 1 1920 960` |
| Chargement réel du garage | `npm run build`, `node tools/audit/serve.mjs <chemin absolu natif de dist> 4390`, puis `node tools/perf/garage-load.mjs http://localhost:4390/ 4 12 4` |
| Quel fichier retarde l'image | la même avec `DETAIL=1` |
| Avant et après à l'écran | `SHOT=a.png` sur chaque banc, puis `node tools/perf/compare-images.mjs a.png b.png diff.png` |
| Processeur | `PROFILE=1` ; pour le lancement, build avec `--minify false` |

Une nouvelle scène a son banc (`tools/perf/<scène>-bench.{html,ts}`, vraie vue, gestes à pas fixe) : copier `garage-bench`.

## Pièges de mesure

| Ce qu'on voit | Ce que c'est |
|---|---|
| La même scène immobile passe de 1 à 15 ms | File d'images pleine sans synchronisation verticale : attendre `onSubmittedWorkDone` à chaque image |
| Premier passage deux à cinq fois plus lent | Cache de programmes vide, Vite qui optimise, serveur qui compresse : jeter ce passage, noter à part le démarrage à froid |
| Page qui ne charge plus après reconstruction | `serve.mjs` garde les anciens fichiers compressés : le relancer |
| Écart de quelques centaines de ms | Bruit : alterner les variantes |

## Du symptôme à la cause

| Symptôme | Chercher d'abord | Remède éprouvé |
|---|---|---|
| Image figée à une première apparition | Matière créée ou compilée à ce moment | Objets prêts et cachés, `compileRest` après la première image (`render/core/precompile.ts`) |
| Beaucoup d'appels de dessin | Un maillage par pièce | `mergeStatic` (`render/core/merge-static.ts`) |
| Plus lent après fusion | Grandes surfaces coloriées avant ce qui les cache | Les grouper à part avec `renderOrder` |
| Lent pendant qu'un dessin 2D s'anime | Texture renvoyée au GPU à chaque image | Peindre une fois ; animer l'objet, ou `texture.repeat`/`offset` |
| Coût qui double avec un personnage | Passe d'ombre | Pas de `castShadow` si rien ne reçoit l'ombre |
| Première image tardive | Fichiers exigés qui ne s'y voient pas | Les demander après ; `preload` (synchrone) pour ceux qui s'y voient |
| Longue tâche avant même la 3D | Calcul fait à l'import d'un module | Résoudre directement, ou calculer à la demande ; figer la sortie par un instantané avant |
| Ça chauffe sans rien faire | Boucle d'images au repos | Dessiner à la demande, minuterie jusqu'au prochain mouvement (`app/garage-stage.ts`) |

## Avant de livrer une scène

- [ ] Rien ne se dessine au repos ni hors champ ; la scène quittée sort de la mémoire (`releasable`).
- [ ] Rien n'est créé au moment d'un geste.
- [ ] Rendu logiciel (CI) : pas d'animation ni de préparation superflue.
- [ ] Budget du lancement tenu (`npm run budget`) ; le moteur 3D n'y entre pas.
- [ ] Scénario `tools/e2e/` étendu ; la CI le joue sur les cinq appareils.
- [ ] Dire ce qui n'a pas été mesuré sur appareil réel.
