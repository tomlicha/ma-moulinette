# Le garage donne sur la route : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le garage de l'accueil perd son home trainer et son tapis : porte levée sur une route, verrière, grande affiche du parcours, étagère à trophées, vélo et chaussures prêts à sortir.

**Architecture:** Les places restent dans `domain/garage/layout.ts`, les règles nouvelles (trophées, état des appareils) sont pures dans `domain/garage/`, le décor dans `render/garage/`, le branchement dans `composition/garage-kit.ts`. Le metteur en scène, le départ et la porte sur le monde gardent leur logique : seules des places changent.

**Tech Stack:** TypeScript, three.js (`three/webgpu`), canevas 2D, Vitest, scénarios Playwright (`tools/e2e`).

**Spec:** [docs/superpowers/specs/2026-12-09-garage-porte-ouverte-design.md](../specs/2026-12-09-garage-porte-ouverte-design.md), avec ses deux captures dans `docs/design/captures/garage-porte-ouverte/`.

## Préalable

La PR #155 (branche `depart-sur-la-route`) doit être **fusionnée dans `main`**. Tant qu'elle ne l'est pas, on ne commence pas. Travailler dans le worktree `C:\Users\Tom\projects\zwift-2-garage-dehors` (branche `garage-porte-ouverte`) ; ne jamais faire `git switch` dans `C:\Users\Tom\projects\zwift-2`.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts`.
- Plus aucun home trainer ni tapis de course dessiné, ni chez soi ni chez les amis. Les panneaux et l'écran Appareils gardent les mots « home trainer » et « tapis ».
- Pas de bois sur les murs ni sur le toit (le bureau, inchangé, reste en bois).
- Murs à 2,5 m ; `HALF_HEIGHT` 1,45 → 1,7 ; `HALF_WIDTH` inchangé (le cadrage ordinateur ne change pas).
- Aucune image au repos ; textures dessinées dans un canevas, aucune image à télécharger ; décor fixe réuni par `mergeStatic` ; au plus 45 maillages dessinés dans la pièce.
- Rendu léger (GPU faible, mouvements réduits) : même décor, sans ombres.
- Budget de lancement 165 Kio : le garage reste chargé à part.
- iPhone bord à bord ; sur téléphone la barre « Ta sortie » reste à droite et ne couvre ni les chaussures ni le vélo.
- Suivre `.claude/skills/scenes-animees` : mesurer avant et après dans la même série.
- Tests unitaires depuis PowerShell : `npx vitest run <chemins>`. Pas d'e2e en local (la CI les joue) : étendre `tools/e2e/scenarios/garage.cjs` dans la tâche qui change le comportement.
- Messages de commit terminés par `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` ; commiter par chemins explicites.

## Review Focus

- La porte est levée au repos : au départ, le dehors disparaît avant que le rideau soit baissé, et on voit un trou uni dans le mur. Attendu : le dehors reste tant que le rideau n'a pas fini de descendre (test en tâche 5).
- Un appareil connu mais pas connecté (au lancement) : pastille grise, « À brancher », le toucher mène au placard (test en tâche 2).
- Une flèche ‹ › de l'affiche touchée pendant un départ : sans effet, le monde en préparation ne change pas (scénario en tâche 3).
- Carnet vide ou progression indisponible : étagère vide, bouton sans compte, le garage s'affiche quand même (test en tâche 4).
- Un nom de séance long élargit « Ta sortie » sur téléphone : la barre ne couvre toujours ni le vélo ni les chaussures (scénario en tâche 2).

## Choix du plan (à relire)

1. Les amis sont dehors **dès l'accueil** (une seule demande à l'affichage, aucune répétition au repos) ; leurs noms et « Rejoindre » apparaissent quand on ouvre la liste, comme aujourd'hui.
2. « Connecté » veut dire connecté, pas seulement connu, pour le vélo et les chaussures (la ceinture et le capteur de foulée restent portés dès qu'ils sont connus).
3. Les trophées d'une même rareté sont identiques : seul leur nombre se voit, la récence n'a pas à être calculée.

---

### Task 1: La pièce

**Files:**
- Modify: `src/domain/garage/layout.ts`
- Modify: `src/render/garage/garage-room.ts`, `src/render/garage/garage-view.ts` (fond de ciel, lumières), `src/render/garage/garage-camera.ts`
- Test: `src/render/garage/garage-room.test.ts`, `src/render/garage/garage-camera.test.ts`

**Interfaces:**
- Produces: `ROOM.height = 2.5` ; nouvelles boîtes `locker`, `board`, `poster`, `door` et places `home`, `locker`, `board`, `poster` ; `GarageRoom.roof: THREE.Group`. `GarageRoom.setDoor(open)` garde sa signature.

| Boîte (`OBJECTS`) | `min` | `max` |
|---|---|---|
| `locker` (contre le mur de gauche, portes vers +x) | `[-3, 0, -1.75]` | `[-2.54, 2.15, -1.05]` |
| `poster` | `[-2.65, 0.58, -2]` | `[-1.51, 2.18, -1.95]` |
| `board` | `[-1.4, 1.045, -2]` | `[-0.26, 1.875, -1.96]` |
| `door` | `[0.05, 0, -2]` | `[2.92, 2.34, -1.96]` |

| Place (`SPOTS`) | x | z | yaw |
|---|---|---|---|
| `home` | 0 | −1,74 | 0 |
| `locker` | −2,05 | −1,4 | −π/2 |
| `board` | −0,8 | −1,48 | π |
| `poster` | −1,4 | −1,5 | −2,2 |

- [ ] **Step 1: Se mettre à jour et mesurer `main`**

```powershell
git fetch origin; git merge origin/main; npm ci; npm i --no-save playwright
npx vite --port 5391   # en arrière-plan
$env:PAGE='garage-bench'; $env:PORT='5391'; $env:SHOT='C:\Users\Tom\AppData\Local\Temp\garage-avant.png'; node tools/perf/run-bench.mjs "" 3 1920 960
```
Noter démarrage, appels de dessin et triangles : ils servent à la tâche 6.

- [ ] **Step 2: Écrire les tests qui échouent**

`garage-camera.test.ts`, à la place du bloc « le tapis de course tient à l'écran » (mêmes `SCREENS`, même caméra) :

```ts
describe('chaque objet à toucher tient à l’écran', () => {
  it.each(Object.entries(SCREENS))('%s : aucun ne dépasse, ni sur les côtés ni en bas', (_, aspect) => {
    const camera = cameraFor(aspect); // la construction de caméra de l'ancien test
    for (const [name, box] of Object.entries(OBJECTS))
      for (const corner of cornersOf(box)) {
        const p = new THREE.Vector3(...corner).project(camera);
        expect(Math.abs(p.x), name).toBeLessThanOrEqual(1);
        expect(p.y, name).toBeGreaterThan(-0.92);
        expect(p.y, name).toBeLessThan(1);
      }
  });
});
```

`garage-room.test.ts` :

```ts
it('la verrière couvre la pièce sans dépasser derrière le mur du fond', () => {
  const r = room();
  r.root.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(r.roof);
  expect(b.min.y).toBeGreaterThanOrEqual(ROOM.height - 0.1);
  expect(b.min.z).toBeGreaterThanOrEqual(ROOM.back - 0.15);
  expect(b.min.x).toBeLessThanOrEqual(-ROOM.halfWidth + 0.1);
  expect(b.max.x).toBeGreaterThanOrEqual(ROOM.halfWidth - 0.1);
});
```
Dans « laisse mobiles… », garder l'assertion du rideau (`setDoor(1)` dessine moins que `setDoor(0)`).

- [ ] **Step 3: Vérifier l'échec**

Run: `npx vitest run src/render/garage` — Expected: FAIL (`roof` absent ; si la caméra passe encore, elle échouera après le déplacement des boîtes sans le nouveau `HALF_HEIGHT`).

- [ ] **Step 4: Déplacer les places et redessiner la pièce**

Valeurs des deux tableaux ci-dessus dans `layout.ts`, `HALF_HEIGHT = 1.7`. Dans `garage-room.ts`, d'après les captures de la spec :

- Murs en parpaings peints : fond `#f2e4c6`, côtés `#e3d0aa`, joints fins en volumes réunis (pas de texture) ; sol béton `#cdbb9c` ; plinthe `#c2410c` ; plus de lattes ni de poteaux en bois.
- Verrière dans `roof` : ceinture d'acier `#2f3a4a` sur les trois murs, montants dans l'axe z tous les 0,75 m, traverses d'un mur à l'autre (z −1,2 ; −0,4 ; 0,4 ; 1,2), une vitre `#cdeeff` d'opacité 0,22 et quelques reflets en un seul maillage transparent.
- Porte : rideau terracotta (mêmes cinq lames, sans hublots), rouleau au-dessus, encadrement acier `#3f4a5a`.
- Placard : le même, tourné de +π/2, adossé en x = −3, casque et bidon dessus.
- Lampe au-dessus de l'affiche (la `PointLight` de la vue la suit : x −2,08, y 2,3, z −1,4) ; petite plante près du tableau, banc en (−1,42 ; −0,25) ; nappe de soleil au sol devant la porte ; ombres de contact douces (une texture radiale, un seul maillage).
- Fond de la scène (`garage-view.ts`) : un ciel clair à la place de la couleur de mur, pour la verrière ; `setPortal` rend ce même ciel quand il quitte `open`.

- [ ] **Step 5: Vérifier**

Run: `npx vitest run src/render/garage src/domain/garage` puis `npm run typecheck; npm run lint` — Expected: PASS. Si « chaque objet tient à l'écran » échoue sur le placard, le reculer (z), ne pas toucher au cadrage.

- [ ] **Step 6: Comparer à la spec** — captures du banc en 1920×960 et 844×390 (`SHOT=…`), lues et comparées aux deux captures de la spec.

- [ ] **Step 7: Commit** — `feat(garage) : parpaings, verrière, porte large et placard contre le mur`

---

### Task 2: Le vélo, les chaussures et leurs pastilles

**Files:**
- Create: `src/domain/garage/devices.ts`, `src/domain/garage/devices.test.ts`
- Modify: `src/domain/garage/layout.ts`, `src/domain/garage/director.ts`
- Modify: `src/render/garage/garage-room.ts`, `src/render/garage/garage-view.ts`
- Modify: `src/ui/home/garage-spots.ts`, `src/composition/garage-kit.ts`
- Test: `src/domain/garage/director.test.ts`, `src/render/garage/garage-room.test.ts`, `tools/e2e/scenarios/garage.cjs`

**Interfaces:**
- Consumes: la pièce de la tâche 1.
- Produces:
  - `installedItems(states: Record<GarageItem, 'disconnected'|'connecting'|'connected'|'error'>, known: (item: GarageItem) => boolean): Record<GarageItem, boolean>`
  - `sportObject(object: 'bike'|'shoes', connected: boolean, run: boolean): { label: string; tag: string; pinned: boolean }`
  - `GarageObject` et `SpotId` : `'shoes'` remplace `'treadmill'` (`GarageItem` ne change pas)
  - `GarageSpotsView.setPinned(spot: GarageSpot, on: boolean): void` (étiquette toujours montrée)
  - `GarageRoom.setConnected(c: { bike: boolean; shoes: boolean }): void` ; `trainer`, `treadmill`, `ghostTrainer`, `ghostTreadmill` disparaissent

Places : `bike` = `[0.23, 0, -1.0]`–`[1.88, 1.1, -0.35]` ; `shoes` = `[-1.73, 0, 0.07]`–`[-0.87, 0.25, 0.49]` ; `SPOTS.bike` = (0 ; −0,6 ; π/2) ; `SPOTS.shoes` = (−0,65 ; 0,15 ; −1,35) ; `PUSH_PATH` = (−0,2 ; −0,5), (−0,27 ; −0,95), (0,03 ; −1,45), `exit`.

- [ ] **Step 1: Tests qui échouent** (`devices.test.ts`)

```ts
const none = { trainer: 'disconnected', hr: 'disconnected', treadmill: 'disconnected', footpod: 'disconnected' } as const;

it('vélo et chaussures ne comptent que connectés ; ceinture et capteur dès qu’on les connaît', () => {
  expect(installedItems(none, () => true)).toEqual({ trainer: false, hr: true, treadmill: false, footpod: true });
  expect(installedItems({ ...none, trainer: 'connected', treadmill: 'connecting' }, () => false)).toEqual({ trainer: true, hr: false, treadmill: false, footpod: false });
});

it('dit quoi brancher, ou quel sport est choisi', () => {
  expect(sportObject('bike', false, false)).toEqual({ label: 'Le vélo : à brancher', tag: 'À brancher', pinned: true });
  expect(sportObject('bike', true, false)).toEqual({ label: 'Le vélo : choisi pour la sortie', tag: 'Vélo', pinned: false });
  expect(sportObject('bike', true, true).label).toBe('Le vélo : rouler à vélo');
  expect(sportObject('shoes', true, true).label).toBe('Les chaussures : choisies pour courir');
  expect(sportObject('shoes', true, false)).toEqual({ label: 'Les chaussures : courir', tag: 'Course', pinned: false });
  expect(sportObject('shoes', false, true).label).toBe('Les chaussures : à brancher');
});
```

`garage-room.test.ts` :

```ts
it('le vélo et les chaussures sont toujours là : seule la pastille change', () => {
  const r = room();
  const before = drawn(r.root);
  r.setConnected({ bike: true, shoes: true });
  expect(drawn(r.root)).toBe(before);
});
```

`director.test.ts` : `visit('treadmill', …)` et `SPOTS.treadmill` deviennent `shoes` ; les tests de poussée et d'obstacles restent tels quels et valident le nouveau `PUSH_PATH`.

- [ ] **Step 2: Vérifier l'échec** — Run: `npx vitest run src/domain/garage src/render/garage` — Expected: FAIL.

- [ ] **Step 3: Implémenter**

- Places et trajet ci-dessus.
- Pièce : plus de trainer ni de tapis ni de pointillés ; un petit support de sol sous l'axe arrière (`bikeAt.x = OBJECTS.bike.min[0] + 0.42`), un paillasson et deux chaussures (dessus doré, semelle blanche), deux pastilles (verte `#2fa36b`, grise `#9aa3ae`) : au moyeu arrière côté caméra, et sur le paillasson.
- Vue : le vélo au repos est ajouté à la scène à y = 0, **roue arrière visible** ; `setItems` appelle `setConnected({ bike: items.trainer, shoes: items.treadmill })` ; `rects()` n'aplatit plus aucune boîte. « Annuler » repose le vélo sur le support par le code actuel (`bike.on === 'trainer'`).
- Kit : `stage.setOwned(installedItems(w.devices.states, (i) => !!w.devices.known(i)))` remplace `owned()` partout ; `showSport()` applique `sportObject` par `setLabel` et `setPinned`. `treadmill` → `shoes` dans `GarageSpotsView` et `pick`.
- `garage-trainer.ts` reste (le dehors l'utilise jusqu'à la tâche 5).

- [ ] **Step 4: Vérifier** — `npx vitest run src/domain/garage src/render/garage src/app/garage-stage.test.ts`, `npm run typecheck; npm run lint` — Expected: PASS.

- [ ] **Step 5: Scénario `garage`**

Au premier `mark` : `bikeLabel: 'Le vélo : à brancher'`. « tapis absent : placard » touche `shoes`. Ajouter, après le choix de la séance, une vérification qui échoue si le rectangle de `[data-spot="bike"]` ou `[data-spot="shoes"]` recoupe celui de `.home-trip` (message : `barre « Ta sortie » sur le vélo|les chaussures`).

- [ ] **Step 6: Comparer à la spec** (captures du banc 1920×960 et 844×390).

- [ ] **Step 7: Commit** — `feat(garage) : vélo sur son support et chaussures à la place du trainer et du tapis`

---

### Task 3: La grande affiche et ses flèches

**Files:**
- Create: `src/render/garage/poster-art.ts`, `src/render/garage/poster-art.test.ts`
- Modify: `src/render/garage/garage-textures.ts`, `src/render/garage/garage-view.ts` (canevas 700 × 980), `src/render/garage/garage-room.ts` (cadre acier, plus de ruban)
- Modify: `src/domain/garage/layout.ts`, `src/ui/home/garage-spots.ts`, `src/composition/garage-kit.ts`, `tools/perf/garage-bench.ts`
- Test: `src/render/garage/garage-textures.test.ts`, `tools/e2e/scenarios/garage.cjs`

**Interfaces:**
- Produces:
  - `type PosterTheme = 'day' | 'night' | 'indoor'` ; `posterPalette(courseId: string): { theme: PosterTheme; sky: readonly [string, string, string]; ridges: readonly [string, string, string] }`
  - `posterProfile(network: RoadNetwork, course: CourseDef, points = 48): number[]` — altitudes le long de `courseLegs` (inversées au retour), de 0 à 1, divisées par `max(120 m, dénivelé)` pour qu'un parcours plat reste plat
  - `PosterContent = { courseId: string; name: string; stats: string; profile: readonly number[] }`
  - `posterNameLines(measure: (text: string, size: number) => number, name: string, maxW: number): { lines: string[]; size: number }` — au plus 3 lignes, taille de départ 150, jamais coupé
  - `POSTER_PILLS = { prev: { x: 105, y: 325 }, next: { x: 595, y: 325 } }`
  - `GarageObject` gagne `'posterPrev'` (`[-2.59, 1.54, -1.96]`–`[-2.37, 1.76, -1.94]`) et `'posterNext'` (`[-1.79, 1.54, -1.96]`–`[-1.57, 1.76, -1.94]`)

- [ ] **Step 1: Tests qui échouent**

`poster-art.test.ts` (avec `WORLDS`) :

```ts
it('la route arc-en-ciel est de nuit, le Vélodrome en salle, un parcours inconnu de jour', () => {
  expect(posterPalette('arc-en-ciel').theme).toBe('night');
  expect(posterPalette('velodrome').theme).toBe('indoor');
  expect(posterPalette('demain').theme).toBe('day');
});

it('chaque parcours a son illustration', () => {
  const ids = WORLDS.courses.map((c) => c.id);
  expect(new Set(ids.map((id) => JSON.stringify(posterPalette(id)))).size).toBe(ids.length);
});

it('le profil vient du vrai relief : l’Alpe monte, la Rive reste basse', () => {
  const of = (id: string) => posterProfile(WORLDS.worldOf(id), WORLDS.course(id)!);
  expect(of('alpe-dhuez')).toHaveLength(48);
  expect(Math.max(...of('alpe-dhuez'))).toBeCloseTo(1);
  expect(Math.max(...of('rive'))).toBeLessThan(0.6);
  for (const c of WORLDS.courses) expect(of(c.id).every((v) => v >= 0 && v <= 1)).toBe(true);
});
```

`garage-textures.test.ts` :

```ts
const measure = (t: string, size: number) => t.length * size * 0.5;

it.each(['Montréal', 'Ascension de l’Alpe d’Huez', 'La très longue boucle des cinq cols et du lac retrouvé'])('%s : entier, trois lignes au plus', (name) => {
  const { lines, size } = posterNameLines(measure, name, 620);
  expect(lines.join(' ')).toBe(name);
  expect(lines.length).toBeLessThanOrEqual(3);
  for (const l of lines) expect(measure(l, size)).toBeLessThanOrEqual(620);
});

it('les pastilles dessinées tombent sur leurs boutons', () => {
  const P = OBJECTS.poster;
  for (const [key, box] of [['prev', OBJECTS.posterPrev], ['next', OBJECTS.posterNext]] as const) {
    const [x, y] = centerOf(box);
    expect(Math.abs(((x - P.min[0]) / (P.max[0] - P.min[0])) * 700 - POSTER_PILLS[key].x)).toBeLessThan(5);
    expect(Math.abs(((P.max[1] - y) / (P.max[1] - P.min[1])) * 980 - POSTER_PILLS[key].y)).toBeLessThan(5);
  }
});
```

`garage-camera.test.ts` : sur 844×390 et 915×412, les centres de `posterPrev` et `posterNext` projetés sont à au moins 44 px l'un de l'autre.

- [ ] **Step 2: Vérifier l'échec** — `npx vitest run src/render/garage` — Expected: FAIL.

- [ ] **Step 3: Implémenter**

- `drawPoster` : fond crème `#fff6e2` ; illustration en aplats sur les 60 % du haut (ciel en dégradé, soleil ou lune et étoiles ou projecteurs selon le thème, trois crêtes dont la plus proche suit `profile`, route en lacets ; piste ovale en salle) ; nom en Barlow Condensed 700, `#14263d`, par `posterNameLines` ; chiffres `#c2410c` ; pastilles rondes crème avec ‹ ›. Attendre `document.fonts?.load('700 150px "Barlow Condensed"')` avant de dessiner. Plus d'image SVG : retirer `sceneSvg`, `sparkSvg`, `kicker` et `svgImage` s'il n'a plus d'autre usage.
- Spots : `posterPrev` (« Parcours précédent ») et `posterNext` (« Parcours suivant »), étiquettes « Précédent » et « Suivant » au survol seulement, déclarés **après** `poster`.
- Kit : `pick` de ces deux-là, avant tout le reste : `if (w.departure.phase !== 'idle') return;` puis `$('home-course-prev' | 'home-course-next').click()`, sans marche ni panneau ni fermeture de la porte. Le rebond existant (`posterPop`) joue par `courseShown`.
- Adapter le banc au nouveau `PosterContent`.

- [ ] **Step 4: Vérifier** — mêmes commandes, plus `npm run typecheck; npm run lint` — Expected: PASS.

- [ ] **Step 5: Scénario `garage`** — toucher `posterNext` change `#home-title` sans ouvrir `home-courses`, `posterPrev` le rend ; dans le bloc « Annuler » (même `evaluate`), un clic sur `posterNext` après « Rouler » laisse le titre inchangé.

- [ ] **Step 6: Comparer à la spec** (captures 1920×960 et 844×390, une fois avec « Ascension de l’Alpe d’Huez » comme nom dans le banc).

- [ ] **Step 7: Commit** — `feat(garage) : grande affiche du parcours, avec ses flèches`

---

### Task 4: L'étagère à trophées

**Files:**
- Create: `src/domain/garage/trophies.ts`, `src/domain/garage/trophies.test.ts`
- Modify: `src/domain/garage/layout.ts`, `src/render/garage/garage-room.ts`, `src/render/garage/garage-view.ts`
- Modify: `src/ui/home/garage-spots.ts`, `src/composition/wiring.ts`, `src/composition/progress.ts`, `src/composition/progress-kit.ts`, `src/composition/garage-kit.ts`
- Test: `src/render/garage/garage-room.test.ts`, `tools/e2e/scenarios/garage.cjs`

**Interfaces:**
- Consumes: `ChallengeState` (`domain/progress/challenges/challenges`), `closet.show('challenges')`.
- Produces:
  - `interface Shelf { gold: number; silver: number; medals: number; done: number; total: number }`
  - `shelfOf(states: readonly ChallengeState[]): Shelf` ; `shelfLabel(shelf: Shelf): string`
  - `GarageRoom.setTrophies(shelf: Shelf): void` ; `GarageView.setTrophies(shelf: Shelf): void`
  - `Wiring.challenges?: { states(): Promise<ChallengeState[]>; open(): void }`
  - `GarageObject` gagne `'trophies'` : `[-1.4, 1.97, -2]`–`[-0.26, 2.36, -1.8]`

- [ ] **Step 1: Tests qui échouent**

```ts
const state = (rarity: 'common' | 'rare' | 'legendary', done = true) => ({ challenge: { rarity }, done }) as ChallengeState;
const many = (n: number, r: Parameters<typeof state>[0]) => Array.from({ length: n }, () => state(r));

it('au plus 3 coupes, les dorées d’abord, et 5 médailles', () => {
  expect(shelfOf([...many(2, 'legendary'), ...many(4, 'rare'), ...many(7, 'common'), state('rare', false)]))
    .toEqual({ gold: 2, silver: 1, medals: 5, done: 13, total: 14 });
  expect(shelfOf(many(4, 'legendary'))).toMatchObject({ gold: 3, silver: 0 });
});

it('dit le compte, et rien tant qu’on ne sait pas', () => {
  expect(shelfLabel(shelfOf([]))).toBe('L’étagère à trophées : tes défis');
  expect(shelfLabel({ gold: 0, silver: 0, medals: 1, done: 1, total: 22 })).toBe('L’étagère à trophées : 1 défi sur 22');
  expect(shelfLabel({ gold: 0, silver: 1, medals: 3, done: 4, total: 22 })).toBe('L’étagère à trophées : 4 défis sur 22');
});
```

`garage-room.test.ts` :

```ts
it('les trophées tiennent en un maillage, remplacé et non empilé', () => {
  const r = room();
  const empty = drawn(r.root);
  r.setTrophies({ gold: 1, silver: 2, medals: 5, done: 8, total: 22 });
  r.setTrophies({ gold: 3, silver: 0, medals: 2, done: 5, total: 22 });
  expect(drawn(r.root)).toBe(empty + 1);
  r.setTrophies({ gold: 0, silver: 0, medals: 0, done: 0, total: 22 });
  expect(drawn(r.root)).toBe(empty);
});
```

- [ ] **Step 2: Vérifier l'échec** — `npx vitest run src/domain/garage src/render/garage` — Expected: FAIL.

- [ ] **Step 3: Implémenter**

- Étagère fixe (planche acier, deux équerres) en x −0,83, y 2,12 ; coupes dessus, médailles pendues dessous. `setTrophies` retire et libère l'ancien maillage, construit les nouveaux volumes (même matière que le décor), les réunit par `mergeStatic`.
- `progress-kit` expose `challenges()` (`progression().challenges`) et `openChallenges()` (`closet.show('challenges')`) ; `progress.ts` les range dans `w.challenges` (liste vide si le morceau a échoué).
- Spot `trophies` : étiquette « Défis » toujours montrée ; `pick` : il marche vers `board`, puis `w.challenges?.open()`.
- Kit : `showTrophies()` appelé **après** `await presented(v)`, sans l'attendre, puis à chaque `w.progressChanged` (envelopper la fonction rangée par `composeProgress`), seulement quand une vue existe ; il pose `view.setTrophies`, `spots.setLabel('trophies', shelfLabel(shelf))` et `stage.redraw()`. Une erreur est journalisée par `w.log`, rien d'autre.

- [ ] **Step 4: Vérifier** — tests, `npm run typecheck; npm run lint`, `npm run build; npm run budget` — Expected: PASS, lancement sous 165 Kio.

- [ ] **Step 5: Scénario `garage`** — `trophies` ajouté à la liste `spots` ; son `aria-label` finit par `défi sur 22` ou `défis sur 22` ; le toucher ouvre `dialog.closet-screen`, Échap la ferme.

- [ ] **Step 6: Commit** — `feat(garage) : étagère à trophées au-dessus du tableau`

---

### Task 5: La porte levée, le dehors et les amis

**Files:**
- Create: `src/render/garage/garage-doorway.ts`, `src/render/garage/garage-doorway.test.ts`
- Modify: `src/render/garage/garage-outside.ts`, `src/render/garage/garage-view.ts`, `src/domain/garage/layout.ts`
- Modify: `src/app/garage-door.ts`, `src/ui/home/garage-visitors-view.ts`, `src/ui/home/home.css`, `src/composition/garage-kit.ts`, `tools/perf/garage-bench.ts`
- Delete: `src/render/garage/garage-trainer.ts`, `src/render/garage/garage-trainer.test.ts`
- Test: `src/render/garage/garage-outside.test.ts`, `src/app/garage-door.test.ts`, `src/render/garage/garage-camera.test.ts`, `tools/e2e/scenarios/garage.cjs`

**Interfaces:**
- Consumes: `Rider.animate(dtS, cadenceRpm, speedMs, standing?, grounded?)` (arrivé avec la PR #155).
- Produces:
  - `doorTarget(portal: PortalState, departing: boolean): 0 | 1` ; `outsideShown(portal: PortalState, lift: number): boolean` (`PortalState` passe dans `garage-doorway.ts`, réexporté par la vue)
  - `GarageView.setFriends(friends: readonly OutsideFriend[]): void` remplace `setDoor(open, friends, animate)`
  - `GarageDoor.look(): void` — une demande de qui est en ligne, sans minuterie ; `GarageDoor` publie aussi porte fermée
  - `GarageOutside` perd `animate` et `pedalling`

`VISITOR_PLACES` : `[0.7, 0, -4.9]`–`[1.2, 1.65, -4.1]` ; `[1.7, 0, -5.8]`–`[2.2, 1.65, -5.0]` ; `[2.55, 0, -4.6]`–`[3.05, 1.65, -3.8]`.

- [ ] **Step 1: Tests qui échouent**

```ts
it('la porte est levée au repos, baissée seulement quand le départ la retient', () => {
  expect(doorTarget('off', false)).toBe(1);
  expect(doorTarget('off', true)).toBe(1);
  expect(doorTarget('closed', true)).toBe(0);
  expect(doorTarget('open', true)).toBe(1);
});

it('le dehors reste tant que le rideau descend, et cède la place à la route', () => {
  expect(outsideShown('off', 1)).toBe(true);
  expect(outsideShown('closed', 0.5)).toBe(true);
  expect(outsideShown('closed', 0)).toBe(false);
  expect(outsideShown('open', 1)).toBe(false);
});
```

`garage-outside.test.ts` : le faux cycliste retient les arguments d'`animate` ; remplacer les assertions sur `turns` et `pedalling` par :

```ts
it('un ami qui roule est en selle, un ami en ligne a le pied à terre, et aucun ne pédale', () => {
  const { outside, made } = fake();
  outside.setRiders({} as never);
  outside.setFriends([{ slot: 1, riding: true }, { slot: 2, riding: false }]);
  expect(made[0]!.posed).toEqual([0, 0, 0, false, 0]);
  expect(made[1]!.posed).toEqual([0, 0, 0, false, 1]);
});

it('les amis ont leur vélo entier, sans home trainer', () => {
  const { outside, made } = fake();
  outside.setRiders({} as never);
  expect(made.every((r) => r.group.getObjectByName(BIKE_NODE.rearWheel)!.visible)).toBe(true);
});
```

`garage-door.test.ts` : « fermée, elle ne dit rien » devient « fermée, elle publie qui est dehors, `open: false` » ; ajouter : `look()` demande une fois et ne pose aucune minuterie.

`garage-camera.test.ts` : sur les cinq écrans, le centre de chaque `VISITOR_PLACES` projeté tombe dans le rectangle projeté de `OBJECTS.door`.

- [ ] **Step 2: Vérifier l'échec** — `npx vitest run src/render/garage src/app/garage-door.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implémenter**

- Dehors : ciel en dégradé et nuages, montagnes enneigées, pelouse, arbres à facettes, une route depuis la porte (un seul maillage indexé, sinon elle scintille) ; fixe réuni par `mergeStatic`. `setGlow` surexpose toujours ciel et pelouse. Les cyclistes à y = 0, roue arrière visible, posés une fois par `animate(0, 0, 0, false, riding ? 0 : 1)`.
- Vue : `doorTarget` et `outsideShown` remplacent `doorOpen` ; `doorLift` part de 1 ; `outside.group.visible = outsideShown(portal, doorLift)` ; `settling` ne parle plus des amis.
- Porte : toucher ouvre ou ferme la **liste**, plus le rideau. Libellés : « La porte du garage : rouler avec d’autres » / « … : fermer la liste », étiquette « Amis » ; la croix du bandeau devient « Fermer ». `look()` à chaque affichage de l'accueil ; `view.setFriends(s.shown)` à chaque publication.
- Noms : un ami qui roule porte « Rejoindre » après son nom (`<small>`), même `aria-label` qu'aujourd'hui.
- Supprimer `garage-trainer.ts` et son test.

- [ ] **Step 4: Vérifier** — `npx vitest run src/render/garage src/app src/domain/garage`, `npm run typecheck; npm run lint` — Expected: PASS.

- [ ] **Step 5: Scénario `garage`** — noms attendus `LéaRejoindre,MarcRejoindre,Zoé` ; Échap ferme la liste et rend le focus à la porte ; un nom touché garde le comportement actuel.

- [ ] **Step 6: Vérifier le départ** — dans le navigateur (`npm run dev`, trainer simulé) : « Rouler » baisse le rideau sans trou dans le mur, le relève sur le monde, le vélo part de son support ; « Annuler » l'y repose. Captures 1920×960 et 844×390 comparées à la spec.

- [ ] **Step 7: Commit** — `feat(garage) : porte levée sur la route, amis dehors avec leur vélo`

---

### Task 6: Mesurer, annoncer, livrer

**Files:**
- Create: `src/domain/whatsnew/catalog/<date du jour>-garage-sur-la-route.ts`
- Create: `docs/audit/<date du jour>-garage-porte-ouverte.md`
- Modify: `docs/performance.md`, `docs/design/accueil-garage.md`

- [ ] **Step 1: Mesurer** — le banc sur la branche puis sur `origin/main` (second worktree), en alternant, deux tours ; WebGPU et `webgl=1`. Écrire démarrage, appels de dessin, triangles avant et après. Un démarrage plus lent de plus de 10 % ou plus de 45 maillages dans la pièce se corrige avant de continuer (méthode de `scenes-animees`).

- [ ] **Step 2: Nouveauté**

```ts
import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Ton garage ouvre sur la route',
  text: 'La porte est levée sur la route, ton vélo et tes chaussures sont prêts à sortir, le parcours s’affiche en grand avec ses flèches, et tes trophées s’alignent au mur.',
  icon: 'home',
} satisfies CatalogEntry;
```
Run: `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` — Expected: PASS.

- [ ] **Step 3: Docs** — `accueil-garage.md` : plan du garage, appareils et pastilles, affiche, étagère, porte et amis, tels que livrés.

- [ ] **Step 4: Tout vérifier** — `npm test; npm run typecheck; npm run lint; npm run build; npm run budget` — Expected: PASS.

- [ ] **Step 5: Commit, pousser, PR vers `main`** (sans demander ; pousser par SSH, le HTTPS échoue). La description dit : ce qui a changé, les mesures, que le garage est figé en CI (aspect et fluidité à vérifier sur appareil), et ce qui n'a pas été essayé sur iPhone, iPad et Pixel réels. Elle se termine par `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Suivre la CI jusqu'au vert sur les cinq profils.
