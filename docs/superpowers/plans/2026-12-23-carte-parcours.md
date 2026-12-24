# Carte des parcours illustrée — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toucher l'affiche du garage ouvre un monde illustré plein cadre où l'on choisit son parcours.

**Architecture:** La géométrie (tracé d'un parcours, places, cadre) est pure, dans `src/domain/`. Une classe de `src/app/` porte les intentions (mettre en avant, choisir, détail, fermer). `src/ui/home/world-map/` dessine deux couches SVG (décor, parcours) sous des boutons HTML, dans un `<dialog>`, chargé avec le morceau du garage.

**Tech Stack:** TypeScript, SVG en chaînes, Vite, vitest (environnement node, sans DOM), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-carte-parcours-design.md`

**Référence à porter :** la maquette, `/tmp/claude-0/s/500001951302/scratchpad/proto/` (`proto.js` : dessin ; `app.js` : cadre et gestes ; `index.html` : styles) ; si ce dossier a disparu, les mêmes fichiers sont dans l'artifact `d387c07c-a7f3-4258-a183-10df6d0a004b` (outil `read_file`). Code jetable : on en reprend les formes, les couleurs et les coordonnées.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render < composition` ; rien dans `src/main.ts`.
- Aucune nouvelle image à télécharger ; `npm run budget` passe ; le code de la carte part avec `garage-kit`, pas au lancement.
- Textes exacts : « Choisis ton parcours », « Choisir ce parcours », « Plan détaillé », « Fermer » (nom de la croix).
- Crédits des vraies routes (`CourseDef.credit`) affichés dans la fiche, téléphone compris.
- Cibles tactiles d'au moins 44 px ; aucun défilement ; iPhone 13 en plein écran 844 × 390.
- `prefers-reduced-motion` : aucune animation. Carte fermée : aucun SVG dans la page.
- Hiver (`w.winter`) : Montréal et Mont-Tremblant enneigés. Course à pied : un coureur sur le tracé.
- Inchangés : flèches ‹ › de l'affiche, ancien menu (vignettes et « Voir la carte du monde »).
- e2e joués par la CI seulement, sur desktop, mac, pixel9, iphone13, ipad. En local : `npx vitest run`, `npm run lint`, `npx tsc --noEmit`.
- Chaque commit finit par les lignes d'attribution de la session.

## Review Focus

1. « Retour » du navigateur ou changement d'écran, carte ouverte : la carte se ferme, la page ne reste pas bloquée (tâche 5).
2. Appareil tourné en portrait, carte ouverte : invitation à tourner et croix utilisable ; au retour en paysage, la carte est recadrée (tâche 5).
3. Affiche touchée pendant un départ vers la route : la carte ne s'ouvre pas (tâche 3).
4. « Choisir » touché deux fois, ou parcours inconnu demandé : un seul choix, aucun sur un inconnu (tâche 3).
5. Au clavier, Entrée sur une pastille garde le focus sur elle ; Échap ferme et rend le focus à l'affiche (tâche 5).

---

### Task 1: Le tracé d'un parcours, les places et le cadre

**Files:**
- Create: `src/domain/course/world-map.ts`, `src/domain/course/world-map.test.ts`
- Modify: `src/domain/course/network-map.ts` (exporter `courseOutline`, bâti sur `geometryOf`)

**Interfaces:**
- Produces:
  - `courseOutline(all: RoadNetwork, courseId: string, stepM?: number): { points: { x: number; z: number }[]; lengthM: number; climbM: number; maxGradePct: number }` (points dans l'ordre et le sens de `courseLegs`)
  - `interface MapSpot { center: [number, number]; size: [number, number]; pin: [number, number]; color: string; stepM: number }` (fractions du cadre)
  - `MAP_SPOTS: Record<string, MapSpot>`
  - `interface MapFrame { width: number; height: number; phone: boolean; unit: number; scale: number; left: number; top: number }`
  - `mapFrame(viewportW: number, viewportH: number): MapFrame`
  - `projectRoute(points: { x: number; z: number }[], spot: MapSpot, frame: MapFrame): [number, number][]`
  - `pinBox(spot: MapSpot, frame: MapFrame): { x: number; y: number; w: number; h: number }`

- [ ] **Step 1: Écrire les tests**

```ts
it('le tracé part du départ de la boucle et connaît sa pente', () => {
  const o = courseOutline(WORLDS, 'col');
  expect(o.lengthM / 1000).toBeCloseTo(16, 0);
  expect(o.maxGradePct).toBeGreaterThan(5);
  expect(o.maxGradePct).toBeLessThanOrEqual(10);
  const { edge, forward } = WORLDS.courseLegs(WORLDS.course('col')!)[0]!;
  const start = edge.pointAt(forward ? 0 : edge.lengthM);
  expect(o.points[0]!.x).toBeCloseTo(start.x, 0);
  expect(o.points[0]!.z).toBeCloseTo(start.z, 0);
});
it('chaque parcours a sa place, et rien de plus', () => {
  expect(Object.keys(MAP_SPOTS).sort()).toEqual(WORLDS.courses.map((c) => c.id).sort());
});
it.each([[1280, 800], [844, 390]])('à %i × %i, les pastilles tiennent dans la carte sans se chevaucher', (w, h) => {
  const f = mapFrame(w, h);
  const boxes = Object.values(MAP_SPOTS).map((s) => pinBox(s, f));
  for (const b of boxes) expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= f.width && b.y + b.h <= f.height).toBe(true);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
});
it('le cadre suit la fenêtre', () => {
  expect(mapFrame(1280, 800)).toEqual({ width: 1280, height: 800, phone: false, unit: 1, scale: 1, left: 0, top: 0 });
  expect(mapFrame(844, 390)).toEqual({ width: 844, height: 390, phone: true, unit: 0.66, scale: 1, left: 0, top: 0 });
  expect(mapFrame(1194, 834)).toMatchObject({ width: 1200, height: 800, phone: false });
  expect(mapFrame(1194, 834).scale).toBeCloseTo(0.995, 3);
});
it('le tracé reste dans sa zone, nord en haut, proportions gardées', () => {
  const spot: MapSpot = { center: [0.5, 0.5], size: [0.2, 0.2], pin: [0, 0], color: '#000', stepM: 40 };
  const [a, b] = projectRoute([{ x: 0, z: 0 }, { x: 100, z: 50 }], spot, mapFrame(1280, 800));
  expect(b![1]).toBeGreaterThan(a![1]); // z croît vers le sud
  expect((b![0] - a![0]) / (b![1] - a![1])).toBeCloseTo(2, 5);
  expect(b![0] - a![0]).toBeCloseTo(256, 5); // 0,2 × 1280
});
```

- [ ] **Step 2:** `npx vitest run src/domain/course/world-map.test.ts` → FAIL (module absent).
- [ ] **Step 3:** Implémenter. Cadre (repris de `app.js`) : téléphone si `viewportH < 520` ; H = 390 ou 800 ; W = H × vw / vh borné à [760, 900] ou [1200, 1500] ; `unit` = 0,66 ou min(W/1280, H/800) ; `scale` = min(vw/W, vh/H) ; `left`/`top` centrent. Places : la table `Z` de `proto.js` (`c`→`center`, `s`→`size`, `p`→`pin`) ; `color` de `arc-en-ciel` `'#9775FA'` ; `stepM` 40, sauf alpe 70, tremblant 350, velodrome 10. `pinBox` : centrée sur `pin`, 150 × 135 sur grand cadre, 110 × 72 sur téléphone.
- [ ] **Step 4:** même commande → PASS. Si deux pastilles se chevauchent, déplacer `pin`, pas la taille de la boîte.
- [ ] **Step 5:** `git commit -m "feat: géométrie de la carte des parcours"`

### Task 2: Le dessin (décor et parcours)

**Files:**
- Create: `src/ui/home/world-map/draw-routes.ts`, `draw-routes.test.ts`, `draw-decor.ts`, `draw-decor.test.ts`

**Interfaces:**
- Consumes: tout ce que produit la tâche 1 ; `velodromeIcon`, `liftIcon` de `network-map.ts`.
- Produces:
  - `type Routes = Record<string, [number, number][]>`
  - `drawDecor(frame: MapFrame, routes: Routes, opts: { winter: boolean }): string` (un `<svg>` complet : sols, eau, chemins, île du ciel, ascenseur, relief, arbres, maisons, moulin, montgolfière, voilier)
  - `drawRoutes(frame: MapFrame, routes: Routes, highlighted: string, sport: 'bike' | 'run'): string` (un `<svg>` complet : tracés, halo, départ, personnage, tiges des pastilles, zones à toucher `.wm-hit[data-id]`)

- [ ] **Step 1: Écrire les tests** (`routes` construit avec `courseOutline` + `projectRoute` sur `WORLDS`, `frame = mapFrame(1280, 800)`)

```ts
it('une zone à toucher par parcours, un seul personnage, sur le parcours mis en avant', () => {
  const svg = drawRoutes(frame, routes, 'alpe-dhuez', 'bike');
  expect(svg.match(/data-id="/g)).toHaveLength(7); // vélodrome compris : son icône se touche
  expect(svg.match(/<animateMotion/g)).toHaveLength(1);
  expect(svg).toContain('wm-rider');
});
it('en course à pied, un coureur', () => expect(drawRoutes(frame, routes, 'col', 'run')).toContain('wm-runner'));
it('au vélodrome, personne sur la piste', () => expect(drawRoutes(frame, routes, 'velodrome', 'bike')).not.toContain('<animateMotion'));
it.each(WORLDS.courses.map((c) => c.id))('%s se dessine sans valeur cassée', (id) => {
  expect(drawRoutes(frame, routes, id, 'bike')).not.toMatch(/NaN|undefined/);
});
it('le décor est toujours le même, et l’hiver le change', () => {
  const summer = drawDecor(frame, routes, { winter: false });
  expect(drawDecor(frame, routes, { winter: false })).toBe(summer);
  expect(drawDecor(frame, routes, { winter: true })).not.toBe(summer);
  expect(summer).not.toMatch(/NaN|undefined/);
});
```

- [ ] **Step 2:** `npx vitest run src/ui/home/world-map` → FAIL.
- [ ] **Step 3:** Porter `draw()` de `proto.js` en deux fichiers (découper en fonctions : sols, eau, ciel, sprites). Aléa à graine fixe recréé à chaque appel. Identifiants SVG préfixés `wm-`. Tirets animés sur le parcours mis en avant, sauf `alpe-dhuez`. Hiver (nouveau, absent de la maquette) : sols des zones `tremblant` et `montreal` blancs, sapins et toits coiffés de neige.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** `git commit -m "feat: décor et tracés de la carte des parcours"`

### Task 3: Les intentions de l'écran et la scène mise en pause

**Files:**
- Create: `src/app/world-map-session.ts`, `world-map-session.test.ts`
- Modify: `src/app/garage-stage.ts`, `src/app/garage-stage.test.ts`

**Interfaces:**
- Produces:
  - `interface WorldMapScreen { open(highlighted: string, opener: HTMLElement | null): void; highlight(id: string): void; close(): void }`
  - `interface WorldMapIntents { highlight(id: string): void; choose(): void; detail(): void; dismiss(): void }`
  - `class WorldMapSession implements WorldMapIntents` — `constructor(screen: WorldMapScreen, deps: { ids: readonly string[]; selected(): string; canOpen(): boolean; choose(id: string): void; detail(id: string): void; covered(on: boolean): void })` et `open(opener: HTMLElement | null): void`
  - `GarageStage.setCovered(covered: boolean): void`

- [ ] **Step 1: Écrire les tests.** Session (écran et `deps` en `vi.fn`) :
  - `open` ouvre sur `selected()` et appelle `covered(true)` ; avec `canOpen() === false`, ni `screen.open` ni `covered` ;
  - `highlight('rive')` puis `choose()` : `choose` reçoit `'rive'`, `close` et `covered(false)` ; un second `choose()` ne rappelle rien ;
  - `highlight('inconnu')` est sans effet ;
  - `dismiss()` ferme sans choisir ; un second `dismiss()` est sans effet ;
  - `detail()` appelle `deps.detail` avec le parcours mis en avant, sans fermer.
  Scène (avec les faux de `garage-stage.test.ts`) :
  - couverte, `redraw()` ne demande aucune image et l'image en attente est annulée ;
  - découverte, `redraw()` n'est pas nécessaire : une image est demandée ;
  - couvrir ne ramène pas le personnage (la suite de `frame` reprend où elle en était, à l'inverse de `setActive(false)`).
- [ ] **Step 2:** `npx vitest run src/app/world-map-session.test.ts src/app/garage-stage.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter. `setCovered(true)` annule image et minuterie sans appeler `sleep()` ; `wake()` ne fait rien tant que couvert.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** `git commit -m "feat: intentions de la carte et pause de la scène du garage"`

### Task 4: La fiche

**Files:**
- Create: `src/ui/home/world-map/card-model.ts`, `card-model.test.ts`
- Modify: `src/ui/home/home-course-art.ts`

**Interfaces:**
- Produces:
  - `courseCard(course: CourseDef, stats: { lengthM: number; climbM: number; maxGradePct: number }): { name: string; chips: { value: string; label: string }[]; pinLine: string; credit: string | undefined }`
  - `courseArt(courseId: string, prefix = 'course-thumb-'): string` (la carte passe `'wm-pin-'` et `'wm-card-'` : pas d'identifiants SVG en double)

- [ ] **Step 1: Écrire les tests**

```ts
const col = WORLDS.course('col')!;
expect(courseCard(col, { lengthM: 16000, climbM: 372, maxGradePct: 9.2 })).toMatchObject({
  chips: [{ value: '16,0', label: 'km' }, { value: '+370', label: 'm montés' }, { value: '9 %', label: 'pente max' }],
  pinLine: '16,0 km · +370 m',
});
expect(courseCard(WORLDS.course('rive')!, { lengthM: 9200, climbM: 3, maxGradePct: 0.4 }).chips)
  .toEqual([{ value: '9,2', label: 'km' }, { value: 'plat', label: 'relief' }]);
expect(courseCard(WORLDS.course('velodrome')!, { lengthM: 499.7, climbM: 0, maxGradePct: 0 })).toMatchObject({
  chips: [{ value: '500 m', label: 'le tour' }, { value: 'plat', label: 'relief' }],
  pinLine: 'piste de 500 m',
});
expect(courseArt('montreal', 'wm-pin-')).toContain('id="wm-pin-montreal-');
```

(L'espace de « 9 % » est insécable.)

- [ ] **Step 2:** `npx vitest run src/ui/home/world-map/card-model.test.ts` → FAIL.
- [ ] **Step 3:** Implémenter ; `pinLine` hors vélodrome = `courseSummary`.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** `git commit -m "feat: fiche d'un parcours sur la carte"`

### Task 5: L'écran, branché sur l'affiche

**Files:**
- Create: `src/ui/home/world-map/world-map-view.ts`, `world-map.css`, `src/composition/world-map.ts`
- Modify: `index.html` (`<dialog id="world-map" class="world-map" aria-label="Choisis ton parcours">` à côté de `#map-dialog`), `src/composition/garage-kit.ts`, `src/composition/wiring.ts` si besoin, `src/ui/home/home-view.ts`, `course-picker.ts`, `course-map.ts`, `garage-panels.ts`
- Create: `tools/e2e/scenarios/carte.cjs`

**Interfaces:**
- Consumes: tâches 1 à 4.
- Produces:
  - `CoursePicker.choose(id: string): void` ; `HomeView.chooseCourse(id: string): void`
  - `CourseMap.open(course: CourseDef): void` (la grande carte actuelle, sur ce parcours, sans changer le choix) ; `HomeView.openCourseDetail(id: string): void`
  - `class WorldMapView implements WorldMapScreen` — `constructor(dialog: HTMLDialogElement, deps: { network: RoadNetwork; winter: boolean; sport(): 'bike' | 'run'; reducedMotion: boolean })`, `bind(intents: WorldMapIntents): void`
  - `composeWorldMap(w: Wiring, covered: (on: boolean) => void): { open(opener: HTMLElement | null): void; dismiss(): void }`

- [ ] **Step 1: Écrire le scénario `carte.cjs`** (modèle : `montreal.cjs` pour `openPage`, `Steps`, `?hiver=0`). Étapes et attentes :
  - toucher `[data-spot="poster"]` : `#world-map` ouvert, 7 `.wm-pin`, la pastille du parcours retenu `aria-pressed="true"` ;
  - géométrie : pastilles, fiche, titre et croix dans la fenêtre, aucune pastille ne recouvre une autre, la fiche, le titre ou la croix ; croix, « Choisir ce parcours » et pastilles ≥ 44 px ; `scrollWidth <= innerWidth` ;
  - toucher `.wm-pin[data-id="alpe-dhuez"]` : la fiche dit « Alpe d’Huez » et ses crédits (`/OpenStreetMap.*IGN/`), `#home-title` inchangé ;
  - « Plan détaillé » : `#map-dialog` ouvert sur l'Alpe ; Échap le ferme, la carte reste ;
  - « Choisir ce parcours » : carte fermée, `#home-title` « Alpe d’Huez », `#world-map svg` absent ;
  - rouvrir, pastille `montreal`, croix : `#home-title` toujours « Alpe d’Huez », focus sur l'affiche ;
  - rouvrir, Tab jusqu'à une pastille, Entrée : le focus reste sur elle ; Échap : fermé, focus sur l'affiche ;
  - rouvrir, `setViewportSize` en portrait (profils tactiles) : `.wm-turn` visible, croix touchable ; retour : pastilles de nouveau dans la fenêtre ;
  - rouvrir puis `location.hash = '#appareils'` : carte fermée, un bouton de l'écran Appareils répond ;
  - aucune erreur de la page.
- [ ] **Step 2:** Implémenter la vue. Deux couches SVG (`.wm-decor` redessiné à l'ouverture et au redimensionnement ; `.wm-routes` à chaque mise en avant), pastilles créées une fois par ouverture et mises à jour ensuite (le focus survit), fiche `.wm-card` (illustration absente sur téléphone ; chiffres ; `renderCourseSparkline` ; « Choisir ce parcours » 44 px au moins ; « Plan détaillé » ; crédits), cartouche (`courseKicker` du parcours mis en avant, « Choisis ton parcours »), croix 44 px, `.wm-turn` (« Tourne ton appareil à l’horizontale pour voir la carte. », affiché par `@media (orientation: portrait) and (pointer: coarse)`, car le `<dialog>` couvre l'invitation de la page). Styles : ceux de la maquette. `showModal()` ; l'événement `close` appelle `intents.dismiss()` ; le focus revient explicitement à `opener` (WebKit ne le garde pas) ; `close()` vide les couches ; `pauseAnimations()` si mouvements réduits.
- [ ] **Step 3:** Brancher. Dans `garage-kit.ts`, `case 'poster'` appelle `worldMap.open(opener)`, sans `walkTo` (le personnage serait caché) ; `canOpen` = `w.departure.phase === 'idle'` ; `covered` = `stage.setCovered` ; `sync()` appelle `dismiss()` quand l'accueil est caché. Retirer `'courses'` de `GaragePanel` (l'élément `#home-courses` reste : ancien menu et textes).
- [ ] **Step 4:** `npx tsc --noEmit && npm run lint && npx vitest run && npm run build && npm run budget` → tout passe.
- [ ] **Step 5:** Capturer sur `npx vite --port 5391` en 1280 × 800 et 844 × 390, comparer à la maquette, corriger jusqu'à liste de défauts vide (skill `design-iteratif`), été et hiver. Mesurer la fluidité (skill `scenes-animees`).
- [ ] **Step 6:** `git commit -m "feat: l'affiche du garage ouvre la carte des parcours"`

### Task 6: Scénarios existants, nouveauté, docs, CI

**Files:**
- Modify: `tools/e2e/scenarios/garage.cjs` (étape « affiche » : `#world-map` au lieu de `home-courses`), `tools/e2e/scenarios/{app,cabines,hiver,alpe,montreal,tremblant}.cjs` (seulement ce qui casse : les cibles tactiles se vérifient sur la carte), `tools/e2e/README.md` (ligne `carte`), `docs/design/accueil-garage.md`, `docs/design/parcours.md`
- Create: `src/domain/whatsnew/catalog/2026-12-23-carte-parcours.ts`

- [ ] **Step 1:** Entrée de nouveauté : `kind: 'improved'`, `title: 'La carte des parcours'`, `text: 'Touche l’affiche du garage : tous les parcours sont posés sur une carte illustrée, tu en regardes un et tu le choisis.'`, `icon: 'map'`, `target: { view: 'accueil', label: 'Voir la carte' }`.
- [ ] **Step 2:** `npx vitest run src/domain/whatsnew` → PASS.
- [ ] **Step 3:** Reprendre les scénarios et les docs.
- [ ] **Step 4:** `git commit`, `git push`, puis `gh api -X POST repos/tomlicha/ma-moulinette/actions/workflows/e2e.yml/dispatches -f ref=claude/carte-parcours`.
- [ ] **Step 5:** Suivre la CI jusqu'au vert sur les cinq profils ; corriger ce qui échoue.
- [ ] **Step 6:** Envoyer à Tom les captures avant/après, et dire ce qui reste à vérifier sur un vrai iPhone.
