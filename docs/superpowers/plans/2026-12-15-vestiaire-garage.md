# Le vestiaire dans le garage — plan de la PR 1

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** la penderie remplace le placard ; la toucher fait avancer le personnage au milieu du garage, la caméra vient à lui et un panneau permet de l'habiller (essai des pièces offertes, Homme / Femme, Vélo / Course) ; le matériel s'ouvre depuis le vélo et les chaussures.

**Architecture :** le metteur en scène (`domain/garage/director.ts`) apprend « s'habiller », « essayer » (gestes) et « se pencher sur un objet » ; la caméra apprend des cadrages rapprochés (`render/garage/garage-camera.ts`) ; une classe d'application `app/garage-dressing.ts` orchestre le vestiaire (état du panneau, essai, cadrage) ; une Vue `ui/home/garage-wardrobe-view.ts` affiche le panneau. La progression (chargée à part) prête au garage ses fonctions de vestiaire par le câblage `w.closet`.

**Tech Stack :** TypeScript, three.js (`three/webgpu`), Vitest, Playwright (`tools/e2e`).

**Spec :** [docs/superpowers/specs/2026-12-15-vestiaire-garage-design.md](../specs/2026-12-15-vestiaire-garage-design.md) — à lire avant toute tâche, avec [accueil-garage.md](../../design/accueil-garage.md) et [defis.md](../../design/defis.md).

## Global Constraints

- Travail dans le worktree `C:/Users/Tom/projects/zwift-2-vestiaire`, branche `vestiaire-garage` ; jamais de `git switch` dans `C:/Users/Tom/projects/zwift-2` (partagé avec d'autres sessions).
- Couches `shared < domain < infra < app < ui, render` (ESLint) ; rien dans `src/main.ts` ; une classe, une responsabilité, un test à côté ; horloge et stockage injectés.
- Au repos, le garage ne dessine **aucune** image ; il dessine en continu **seulement** vestiaire ouvert. Mouvements réduits et rendu léger (`degraded`) : aucun trajet, la caméra coupe, pas de geste.
- Budget de lancement 165 Kio intouché : tout passe par `garage-kit` (chargé à part) ou `progress-kit`.
- Aucun défilement ; iPhone 844 × 390 plein écran, panneau bord à bord, sans coins arrondis, marges de l'encoche.
- Textes français, mots du cycliste ; jamais de réécriture de fichier par PowerShell `Get-Content`/`Set-Content` (accents) : outils d'édition.
- Tests unitaires depuis PowerShell : `npx vitest run <chemin>` ; tout passe avant chaque commit (`npx vitest run`, `npx tsc --noEmit`, `npx eslint src`).
- Commits terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **« Rouler » ou le pédalage pendant le vestiaire** : le vestiaire se ferme, l'essai est retiré, la caméra revient, puis le départ se joue comme d'habitude (test : Task 8, `ferme tout quand le départ commence`).
2. **L'accueil quitté vestiaire ouvert** (changement d'écran, sortie lancée au pédalage, ancien menu) : panneau fermé, essai retiré, plus d'images en continu (Task 8, `ferme tout quand l'accueil se cache` ; Task 3, `cesse de dessiner après leave`).
3. **La tenue change ailleurs pendant un essai** (autre appareil, découverte « Le porter ») : le panneau suit la tenue enregistrée ; un essai d'une pièce qui n'est plus offerte est retiré (Task 8, `refresh retire un essai devenu impossible`).
4. **Vélo / Course avec un emplacement du vélo ouvert** (cadre) : retour au maillot et la caméra revient au personnage (Task 8, `passer en course ramène au maillot`).
5. **La scène refaite au retour d'une sortie** : cadrage du garage, pas de rotation résiduelle, personnage au mur (Task 4, `setFocus room sans scène précédente` ; Task 8, `close est sans effet fermé`).

---

### Task 0 : rendus de la penderie, montrés à Tom

Aucune autre tâche n'en dépend, sauf la Task 6. Les Tasks 1 à 5 et 7 à 9 avancent pendant ce temps.

**Files :** maquette jetable dans `tools/preview` (non commitée), images dans le dossier scratchpad.

- [ ] **Step 1 :** construire une maquette de la penderie à l'encombrement de `OBJECTS.locker` (`[-3, 0, -1.75]` → `[-2.54, 2.15, -1.05]`) : armoire bois à facettes, palette `C` de `garage-room.ts`, portes entrouvertes (≈ 35°), tringle, 4 maillots sur cintres (couleurs `0x5be3c9`, `0xff8a3c`, `0x16181d`, `0xf4f4f0`), casque et bidon dessus. Deux variantes au plus (bois clair / bois peint), d'après une penderie réelle (pas de marque).
- [ ] **Step 2 :** captures dans la vraie scène (`shot=…` de `tools/preview`) : plan du garage 1280 × 800 et 844 × 390, plus un plan rapproché.
- [ ] **Step 3 :** publier la planche (artefact privé) et demander son choix à Tom. **Arrêt** jusqu'à sa réponse pour la Task 6 ; s'il refuse, nouvelles variantes (on ne revient pas au placard).

### Task 1 : le plan du garage — penderie, place du vestiaire, matériel par sport

**Files :**
- Modify : `src/domain/garage/layout.ts`, `src/domain/garage/devices.ts`, `src/domain/garage/devices.test.ts`
- Create : `src/domain/garage/route.test.ts`
- Modify (renommage) : tous les usages de `'locker'` (`git grep -n "'locker'" src`)

**Interfaces :**
- Produces : `GarageObject` : `'wardrobe'` remplace `'locker'` (même boîte) ; `SpotId` : `'wardrobe'` remplace `'locker'` (même place) et s'ajoute `'dressing'` ; `SPOTS.dressing = { x: -0.3, z: -0.35, yaw: 0 }` ; `gearOf(sport: 'bike' | 'run'): GarageItem[]` ; `sportObject(object: 'bike' | 'shoes', connected: boolean): { label: string; tag: string; pinned: boolean }` (plus de paramètre `run`).

- [ ] **Step 1 : tests qui échouent**

```ts
// route.test.ts
it('va du mur au vestiaire et en revient sans traverser le banc ni le vélo', () => {
  for (const [a, b] of [[SPOTS.home, SPOTS.dressing], [SPOTS.dressing, SPOTS.home], [SPOTS.wardrobe, SPOTS.dressing]]) {
    const path = [a, ...routeTo(a, b)];
    expect(path.at(-1)).toEqual({ x: b.x, z: b.z });
    expect(crosses(path, [OBJECTS.bike, BENCH, DESK])).toBe(false); // helper local : échantillonne tous les 2 cm
  }
});
it('la place du vestiaire est libre à 0,3 m autour', () => { /* aucune boîte d'obstacle à moins de 0.3 m de SPOTS.dressing */ });
// devices.test.ts
it('le matériel du vélo et celui de la course', () => {
  expect(gearOf('bike')).toEqual(['trainer', 'hr']);
  expect(gearOf('run')).toEqual(['treadmill', 'footpod', 'hr']);
});
it('le vélo branché ouvre son matériel', () => {
  expect(sportObject('bike', true)).toEqual({ label: 'Le vélo : ton matériel', tag: 'Vélo', pinned: false });
  expect(sportObject('shoes', false)).toEqual({ label: 'Les chaussures : à brancher', tag: 'À brancher', pinned: true });
});
```

- [ ] **Step 2 :** `npx vitest run src/domain/garage` → FAIL (`dressing`, `gearOf` inconnus).
- [ ] **Step 3 :** implémenter ; renommer `locker` en `wardrobe` partout (plan, `route.ts`, `director.ts`, vue, spots, kit, tests). Si `routeTo` passe par le banc, ajuster `SPOTS.dressing` (x entre −0,6 et 0) plutôt que `routeTo`.
- [ ] **Step 4 :** `npx vitest run src/domain/garage` et `npx tsc --noEmit` → PASS.
- [ ] **Step 5 :** commit « Garage : la penderie à la place du placard, la place du vestiaire, le matériel par sport ».

### Task 2 : le metteur en scène — se pencher sur le vélo ou les chaussures

**Files :** Modify `src/domain/garage/director.ts`, `director.test.ts`, `src/app/garage-stage.ts`, `garage-stage.test.ts`, `src/render/garage/garage-view.ts` (carton retiré)

**Interfaces :**
- Produces : `GarageDirector.fetch(item: GarageItem, at: 'bike' | 'shoes'): void` ; `GarageStage.fetch(item: GarageItem, at: 'bike' | 'shoes', result: Promise<boolean>): void` ; `GarageAct` gagne `'tend'`, perd `'carry'` ; `GarageFrame.carrying` disparaît, ainsi que l'étape `take` et `TAKE_S`.

- [ ] **Step 1 : tests qui échouent** (remplacent ceux du placard)

```ts
it('va au vélo, se penche pendant la recherche, installe, revient', () => {
  const d = new GarageDirector();
  d.fetch('trainer', 'bike');
  const f = run(d, 5); // helper existant : update par pas de 1/60 s
  expect([f.x, f.z]).toEqual([SPOTS.bike.x, SPOTS.bike.z]);
  expect(f.act).toBe('tend');
  expect(f.doorOpen).toBe(0);
  d.fetchResult('trainer', true);
  const events = runEvents(d, 5);
  expect(events).toContainEqual({ kind: 'installed', item: 'trainer' });
  expect(run(d, 5).atHome).toBe(true);
});
it('recherche ratée : se relève et revient, rien d’installé', () => { /* fetch('footpod','shoes'), fetchResult false → pas d'événement installed, atHome */ });
```

- [ ] **Step 2 :** `npx vitest run src/domain/garage/director.test.ts src/app/garage-stage.test.ts` → FAIL.
- [ ] **Step 3 :** `fetch` : `[...goTo(at), { k: 'await', item }]` ; réussi : `install` puis `goTo('back')` ; raté : `goTo('back')`. `act()` rend `'tend'` sur l'étape `await`. Retirer `carrying`, `take`, la pose et le maillage du carton dans la vue et `garage-rider.ts`.
- [ ] **Step 4 :** mêmes tests → PASS ; `npx tsc --noEmit`.
- [ ] **Step 5 :** commit « Garage : on ajoute un appareil au vélo ou aux chaussures, plus au placard ».

### Task 3 : le metteur en scène — s'habiller, essayer, se tourner

**Files :**
- Create : `src/domain/garage/fit.ts`, `fit.test.ts`
- Modify : `src/domain/garage/director.ts`, `director.test.ts`, `src/app/garage-stage.ts`, `garage-stage.test.ts`

**Interfaces :**
- Produces :
  - `type FitGesture = 'torso' | 'head' | 'eyes' | 'feet' | 'hands'` ; `fitGestureOf(slot: Slot): FitGesture | null` (maillot, cuissard → torso ; casque → head ; lunettes, verres → eyes ; chaussures, chaussettes → feet ; gants → hands ; cadre, guidoline, selle, pneus → null) ; `FIT_S = 0.9`.
  - `GarageDirector.dress(instant = false): void` : penderie (portes ouvertes), puis `dressing`, portes refermées ; il y reste (`staying = 'dressing'`) jusqu'à `leave()`. `instant` : posé à `dressing`, portes fermées.
  - `GarageDirector.fit(g: FitGesture): void` : seulement à `dressing` ; remplace un geste en cours ou en attente.
  - `GarageDirector.turnTo(toward: 'camera' | 'bike'): void` : à `dressing`, cap 0 ou cap vers le centre de `OBJECTS.bike`.
  - `GarageAct` gagne `'model'` (debout au vestiaire, rien d'autre) et `'fit'` ; `GarageFrame.fit: { gesture: FitGesture; phase: number } | null`.
  - `GarageStage.dress()`, `fit(g)`, `turnTo(t)` ; tant que `frame.act` vaut `'model'` ou `'fit'` (et pas `still`), une image par rafraîchissement ; `dress()` en `still` appelle `director.dress(true)`.

- [ ] **Step 1 : tests qui échouent**

```ts
// fit.test.ts
it.each([['jersey', 'torso'], ['shorts', 'torso'], ['helmet', 'head'], ['lens', 'eyes'], ['sock', 'feet'], ['glove', 'hands'], ['frame', null], ['tyre', null]])('%s → %s', (slot, g) => expect(fitGestureOf(slot as Slot)).toBe(g));
// director.test.ts
it('va à la penderie, l’ouvre, s’avance au milieu et la referme', () => {
  const d = new GarageDirector();
  d.dress();
  const seen = sample(d, 8); // les images, pas de 1/60 s
  expect(Math.max(...seen.map((f) => f.doorOpen))).toBe(1);
  const last = seen.at(-1)!;
  expect([last.x, last.z, last.yaw]).toEqual([SPOTS.dressing.x, SPOTS.dressing.z, 0]);
  expect(last.doorOpen).toBe(0);
  expect(last.act).toBe('model');
  expect(last.busy).toBe(false);
});
it('un geste d’essai remplace le précédent et dure FIT_S', () => { /* dress, run, fit('torso'), run 0.3, fit('head') → frame.fit.gesture 'head', phase < 0.1 ; après FIT_S, act 'model' */ });
it('fit sans être au vestiaire ne fait rien', () => { /* d.fit('head') → frame.fit null */ });
it('se tourne vers le vélo et revient face à la caméra', () => { /* turnTo('bike') → yaw = atan2(bx - x, bz - z) ; turnTo('camera') → 0 */ });
it('leave le ramène au mur', () => { /* dress, run, leave, run → atHome */ });
it('dress(true) le pose au milieu sans trajet', () => { /* update(0) → x,z de dressing, act 'model' */ });
// garage-stage.test.ts (faux requestFrame / setTimer existants)
it('dessine en continu au vestiaire', () => { /* attach, dress, avancer 20 images après l’arrivée → requestFrame toujours redemandé */ });
it('cesse de dessiner après leave', () => { /* dress, arriver, leave, arriver au mur → plus de requestFrame, seulement la minuterie du coup d'œil */ });
it('mouvements réduits : posé au milieu, une seule image', () => { /* reducedMotion: true, dress → frame à dressing, pas d'image en continu */ });
```

- [ ] **Step 2 :** `npx vitest run src/domain/garage src/app/garage-stage.test.ts` → FAIL.
- [ ] **Step 3 :** implémenter (nouvelle tâche `kind: 'dress'` ; étape `{ k: 'fit'; gesture; t }` ; un cap demandé par `turnTo` remplace celui de `SPOTS.dressing` dans `spot()` tant qu'il y reste).
- [ ] **Step 4 :** mêmes tests → PASS.
- [ ] **Step 5 :** commit « Garage : le personnage s'avance pour s'habiller, essaie et se tourne vers le vélo ».

### Task 4 : la caméra vient au personnage ou au vélo

**Files :** Modify `src/render/garage/garage-camera.ts`, `garage-camera.test.ts`, `src/render/garage/garage-view.ts`

**Interfaces :**
- Produces :
  - `focusFrame(aspect: number, focus: 'rider' | 'bike', at: { x: number; z: number }, freeShare: number): CameraFrame` : `rider` cadre une boîte 0,6 × 1,9 × 0,4 m centrée sur `at` ; `bike` cadre `OBJECTS.bike` ; la boîte tient dans la part gauche `freeShare` de l'écran (le panneau est à droite), marges de 6 %, caméra un peu en plongée comme `garageCamera`.
  - `GarageView.setFocus(focus: 'room' | 'rider' | 'bike', freeShare: number, instant: boolean): void` : glisse en `FOCUS_S = 1.0` s (`blendFrames` + smoothstep), ou coupe si `instant` ; `settling` vrai pendant le glissement ; `rects()` suit la caméra du moment.
  - `GarageView.setSpin(degrees: number): void` : rotation ajoutée au cap du personnage visible tant que `act` vaut `model` ou `fit` (remise à 0 par l'appelant à la fermeture).

- [ ] **Step 1 : tests qui échouent** (projection sténopé locale au test, à partir de `CameraFrame`)

```ts
it.each([[844 / 390, 0.5], [915 / 412, 0.5], [1280 / 800, 0.66], [1194 / 834, 0.66]])('le personnage tient dans la part libre (%f, %f)', (aspect, free) => {
  const c = focusFrame(aspect, 'rider', SPOTS.dressing, free);
  const pts = corners(riderBox(SPOTS.dressing)).map((p) => project(c, aspect, p)); // x, y dans [0,1]
  expect(Math.min(...pts.map((p) => p.x))).toBeGreaterThanOrEqual(0.03);
  expect(Math.max(...pts.map((p) => p.x))).toBeLessThanOrEqual(free - 0.03);
  expect(Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))).toBeGreaterThan(0.6); // en pied, grand
});
it('le vélo tient dans la part libre', () => { /* même chose avec OBJECTS.bike, largeur > 0.45 × free */ });
it('setFocus room sans scène précédente : cadrage du garage', () => { /* test de garage-camera : focusFrame n'est pas appelé, garageCamera(aspect) reste la référence (vérifié par la fonction pure `frameFor(focus, …)` exportée pour le test) */ });
```

- [ ] **Step 2 :** `npx vitest run src/render/garage/garage-camera.test.ts` → FAIL.
- [ ] **Step 3 :** implémenter `focusFrame` (distance pour que la hauteur tienne, puis décalage latéral de la cible pour centrer la boîte dans la part libre) et `frameFor(focus, aspect, at, freeShare): CameraFrame` ; dans `GarageView`, garder `from`, `to`, `t` du glissement et les appliquer dans `show()` et `resize()` ; le départ (`chase`) part du cadrage du garage (le vestiaire est fermé avant).
- [ ] **Step 4 :** PASS ; `npx tsc --noEmit`.
- [ ] **Step 5 :** commit « Garage : la caméra s'approche du personnage ou du vélo ».

### Task 5 : les poses — respirer, essayer, se pencher

**Files :** Modify `src/render/riders/garage-pose.ts` (+ son test existant ou `garage-pose.test.ts` à créer), `src/render/garage/garage-rider.ts`, `garage-rider.test.ts`

**Interfaces :**
- Consumes : `GarageAct` `'tend' | 'model' | 'fit'`, `GarageFrame.fit` (Tasks 2, 3).
- Produces : `modelLifeAt(t: number): { breath: number; shift: number; look: number }` (respiration période ≈ 4 s, `breath` ∈ [0, 1] ; poids d'une jambe sur l'autre période ≈ 7 s, `shift` ∈ [−1, 1] ; coup d'œil `look` en rad, |look| ≤ 0,5, vers la caméra puis le panneau) ; `solveFitPose(g: FitGesture, phase: number, body?: Body): Pose` ; `solveTendPose(body?: Body): Pose`.

- [ ] **Step 1 : tests qui échouent**

```ts
it('modelLifeAt reste dans ses bornes et respire', () => {
  const s = Array.from({ length: 800 }, (_, i) => modelLifeAt(i / 40));
  expect(Math.min(...s.map((x) => x.breath))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...s.map((x) => x.breath))).toBeLessThanOrEqual(1);
  expect(Math.max(...s.map((x) => Math.abs(x.look)))).toBeLessThanOrEqual(0.5);
  expect(new Set(s.map((x) => Math.sign(x.shift))).size).toBeGreaterThan(1);
});
it.each(['torso', 'head', 'eyes', 'feet', 'hands'] as const)('%s : la main touche la pièce à mi-geste', (g) => {
  const hand = handOf(solveFitPose(g, 0.5)); // helper : position du poignet par la cinématique de rider-pose
  expect(dist(hand, landmarkOf(g))).toBeLessThan(0.08); // bas du maillot, casque, tempe, cheville, autre main
});
it('penché sur l’objet : les mains sous 0,7 m', () => expect(handOf(solveTendPose())[1]).toBeLessThan(0.7));
it('le garage-rider respire en act model', () => { /* animate deux fois à 1 s d'écart en act 'model' → la rotation du buste change */ });
```

- [ ] **Step 2 :** `npx vitest run src/render/riders src/render/garage/garage-rider.test.ts` → FAIL.
- [ ] **Step 3 :** implémenter avec `withArm`/`withLeg` existants ; fondus comme `reach`/`write` (`toward`) ; en `model`, `idleWakeMs` → `undefined` (la Task 3 dessine déjà en continu).
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit « Garage : le personnage respire au vestiaire, essaie ses pièces, se penche sur le vélo ».

### Task 6 : la penderie en 3D (après l'accord de Tom, Task 0)

**Files :**
- Create : `src/domain/garage/rack.ts`, `rack.test.ts`
- Modify : `src/render/garage/garage-room.ts`, `garage-room.test.ts`, `src/render/garage/garage-view.ts`, `docs/performance.md`

**Interfaces :**
- Produces : `rackColors(owned: readonly Piece[], max = 4): number[]` (couleurs `paint.jersey.color` des maillots possédés, dans l'ordre de `owned`, sans doublon ; vide → `[0x5be3c9]`) ; `GarageRoom.wardrobeDoors: [Object3D, Object3D]` (remplace `lockerDoors`) ; `GarageRoom.setRack(colors: number[])` ; `GarageView.setRack(colors: number[])`.

- [ ] **Step 1 : tests qui échouent** : `rackColors` (sans maillot → origine ; 6 maillots → 4 ; doublons retirés) ; `garage-room.test.ts` : la penderie tient dans `OBJECTS.wardrobe`, `setRack([a, b])` montre 2 cintres et cache les autres.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** modèle retenu par Tom ; parties fixes dans `mergeStatic`, cintres à part (couleur changeable) ; pas de `castShadow` sur les cintres.
- [ ] **Step 4 :** PASS ; **mesure** (skill `scenes-animees`) : `garage-bench` et `tools/perf/garage-page.cjs`, `main` contre la branche, deux tours alternés, plus une mesure vestiaire ouvert (images par seconde, régularité) ; écrire le résultat dans `docs/performance.md`.
- [ ] **Step 5 :** commit « Garage : la penderie et ses maillots ».

### Task 7 : les panneaux — matériel du vélo ou de la course, vestiaire

**Files :**
- Modify : `index.html` (panneaux du garage), `src/ui/home/home.css`, `src/ui/home/garage-panels.ts`, `src/ui/home/garage-spots.ts`, `garage-spots.test.ts`
- Rename : `src/ui/home/garage-locker-view.ts` → `garage-gear-view.ts` (+ test)
- Create : `src/ui/home/garage-wardrobe-view.ts`, `src/ui/home/dress-gesture.ts`, `dress-gesture.test.ts`

**Interfaces :**
- Consumes : `gearOf` (Task 1) ; `closet-model.ts` (`slotCounts`, `slotLabel`, `swatchOf`, `ORIGIN_SWATCH`, `originLabel`, `choicesLabel`, `figureChoices`).
- Produces :
  - `GaragePanel = 'courses' | 'gear' | 'computer' | 'wardrobe'` ; `#garage-locker` devient `#garage-gear` ; nouvel `<aside id="garage-wardrobe" class="garage-panel" data-side="right" data-scrimless>` et `<div id="garage-dress-catcher" class="garage-dress-catcher" hidden>` sur la scène ; un panneau `data-scrimless` n'ouvre pas le voile.
  - `GarageGearView.render(rows: LockerRow[], sport: 'bike' | 'run')` : seulement `gearOf(sport)`, titre « Matériel vélo » / « Matériel course », surtitre « Le vélo » / « Les chaussures ».
  - Spot `wardrobe` : `{ label: 'La penderie : ta tenue', tag: 'Penderie', always: true }`.
  - `DressState` et `WardrobeSignals` (exportés par `garage-wardrobe-view.ts`) :

```ts
export interface DressState {
  mode: 'outfit' | 'choice';
  slot: Slot;
  page: number;
  /** La pièce offerte qu'il porte à l'essai. */
  trying: string | undefined;
  content: ClosetContent; // de ui/progress/closet-screen.ts (type seul)
}
export interface WardrobeSignals {
  slot(slot: Slot): void;
  wear(slot: Slot, pieceId: string | undefined): void;
  page(delta: -1 | 1): void;
  choice(): void;
  tryOn(pieceId: string): void;
  take(pieceId: string): void;
  later(): void;
  figure(f: Figure): void;
  sport(s: WardrobeSport): void;
  close(): void;
}
export class GarageWardrobeView { constructor(host: HTMLElement, signals: WardrobeSignals); render(s: DressState): void }
```

  - `DressGesture` : `press(id: number, x: number, y: number)`, `move(id, x, y): number` (degrés à ajouter, un par pixel, comme `ClosetTurn`), `release(id, x, y, onRider: boolean): 'close' | null` (un toucher de moins de 6 px hors du personnage ferme ; un glissement ou un toucher sur lui, rien).

- [ ] **Step 1 : tests qui échouent** : `dress-gesture.test.ts` (glissement de 40 px → 40° et pas de fermeture ; toucher de 3 px hors du personnage → `'close'` ; sur lui → `null` ; un second doigt ignoré) ; `garage-spots.test.ts` (le spot `wardrobe` et son étiquette) ; `garage-gear-view` (pour `run` : trois lignes treadmill, footpod, hr ; titre « Matériel course »), dans l'environnement de test de `garage-computer.test.ts`.
- [ ] **Step 2 :** FAIL.
- [ ] **Step 3 :** implémenter. Panneau du vestiaire, en tête : « Ma tenue », « Niveau n », Homme / Femme (style `.cl-figure`), Vélo / Course (même interrupteur) ; corps : emplacements (liste compacte avec nombre), pièces par pages de 6 (première : origine), bouton doré « n pièces à choisir › » ; mode `choice` : trois offres (pastille, nom, emplacement), toucher une offre = `tryOn`, celle essayée a « Je la prends » (`take`), « ‹ Plus tard » (`later`). Largeur : `min(50vw, …)` sur téléphone, environ un tiers ailleurs, bord à bord sur iPhone. Rien ne défile.
- [ ] **Step 4 :** PASS ; `npx tsc --noEmit` ; `npx eslint src`.
- [ ] **Step 5 :** commit « Garage : panneaux du matériel et du vestiaire ».

### Task 8 : l'orchestration — `GarageDressing`

**Files :**
- Modify : `src/domain/progress/wardrobe/wardrobe.ts`, `wardrobe.test.ts`
- Create : `src/app/garage-dressing.ts`, `garage-dressing.test.ts`

**Interfaces :**
- Consumes : `fitGestureOf`, `FitGesture` (Task 3) ; `DressState`, `WardrobeSignals` (Task 7) ; `kitsOf`, `paintsOf`.
- Produces :
  - `tryOn(wardrobe: Wardrobe, pieceId: string, sport: WardrobeSport): Wardrobe` (domaine) : met la pièce à son emplacement dans la tenue de `sportFor(slot, sport)`, **sans** vérifier qu'on la possède ; pièce inconnue → `wardrobe` tel quel.
  - `GarageDressing implements WardrobeSignals` :

```ts
export interface DressingDeps {
  closet: ClosetAccess; // { content(): ClosetContent; wear(slot, id): void; choose(level, id): void; chooseFigure(f): void; current(): Wardrobe }
  chooseSport(s: WardrobeSport): void;
  stage: { dress(): void; fit(g: FitGesture): void; turnTo(t: 'camera' | 'bike'): void; leave(): void };
  view: { setFocus(f: 'room' | 'rider' | 'bike'): void; setSpin(deg: number): void; dressTrial(kits: { bike: Paints; run: Paints } | undefined): void };
  panel: { show(s: DressState): void; hide(): void };
}
export class GarageDressing implements WardrobeSignals {
  constructor(deps: DressingDeps);
  get isOpen(): boolean;
  open(): void;
  close(): void;          // aussi le signal `close`
  spin(deltaDeg: number): void;
  refresh(): void;        // la tenue ou le carnet ont changé ailleurs
}
```

- [ ] **Step 1 : tests qui échouent** (faux `deps` qui notent les appels)

```ts
it('ouvre : il s’avance, la caméra vient à lui, le panneau montre le maillot', () => { /* stage.dress, view.setFocus('rider'), panel.show({ mode: 'outfit', slot: 'jersey', page: 0, trying: undefined }) */ });
it('un emplacement du vélo : caméra sur le vélo, il se tourne vers lui ; un vêtement : retour', () => { /* slot('frame') → setFocus('bike'), turnTo('bike') ; slot('helmet') → setFocus('rider'), turnTo('camera') */ });
it('porter une pièce : enregistrée, avec son geste', () => { /* wear('helmet', 'x') → closet.wear, stage.fit('head') ; wear('tyre', 'y') → pas de fit */ });
it('essayer une offre : portée sans être enregistrée, avec son geste', () => { /* tryOn(id) → view.dressTrial(kitsOf(tryOn(current, id, sport))), stage.fit(...), closet.choose non appelé */ });
it('je la prends : choisie, l’essai retiré', () => { /* take(id) → closet.choose(level, id), view.dressTrial(undefined) */ });
it('plus tard ou fermer : la tenue d’avant revient', () => { /* later() → dressTrial(undefined), mode 'outfit' ; idem close() */ });
it('fermer : il retourne au mur, la caméra recule, plus de rotation', () => { /* close → stage.leave, setFocus('room'), setSpin(0), panel.hide */ });
it('close est sans effet fermé', () => { /* close() sans open → aucun appel */ });
it('passer en course ramène au maillot', () => { /* slot('frame') puis sport('run') → chooseSport('run'), slot 'jersey', setFocus('rider') */ });
it('refresh retire un essai devenu impossible', () => { /* tryOn(id) ; content().pending devient undefined ; refresh → dressTrial(undefined), mode 'outfit' */ });
it('ferme tout quand le départ commence', () => { /* l'appelant (Task 9) appelle close() : vérifié ici que close() après tryOn retire l'essai et rend la caméra */ });
it('ferme tout quand l’accueil se cache', () => { /* idem, via close() */ });
// wardrobe.test.ts
it('tryOn porte une pièce qu’on n’a pas encore, dans la tenue du bon sport', () => { /* pièce de cadre en sport run → outfit bike */ });
```

- [ ] **Step 2 :** `npx vitest run src/app/garage-dressing.test.ts src/domain/progress/wardrobe` → FAIL.
- [ ] **Step 3 :** implémenter ; `spin` cumule et appelle `view.setSpin` ; les pages suivent `PER_PAGE = 6`.
- [ ] **Step 4 :** PASS.
- [ ] **Step 5 :** commit « Vestiaire du garage : l'orchestration (essai, cadrage, gestes) ».

### Task 9 : le branchement — garage, progression, ancien écran

**Files :** Modify `src/composition/wiring.ts`, `src/composition/garage-kit.ts`, `src/composition/progress-kit.ts`, `src/ui/progress/closet-screen.ts`, `src/render/garage/garage-view.ts` (`dressTrial`)

**Interfaces :**
- Consumes : tout ce qui précède.
- Produces : `Wiring.closet?: ClosetAccess & { openScreen(tab: 'outfit' | 'challenges'): void }` (posé par `progress-kit`) ; `Wiring.openGarageWardrobe?: () => boolean` (posé par `garage-kit` : vrai s'il a ouvert le vestiaire, c'est-à-dire scène `ready`, accueil actif, pas de départ) ; `ClosetDeps.openOutfit?: () => boolean` ; `GarageView.dressTrial(kits | undefined)` (peint l'essai par-dessus la tenue, `undefined` remet la tenue).

- [ ] **Step 1 : brancher** :
  - `pick('wardrobe')` : `dressing.open()` si la scène est `ready`, sinon `w.closet?.openScreen('outfit')` ; `pick('bike' | 'shoes')` : `walkTo(spot)`, `gear.render(rows, spot === 'bike' ? 'bike' : 'run')`, `panels.show('gear')` ; `add(item)` : `stage.fetch(item, gearAt, outcome(...))` (`gearAt` : l'objet qui a ouvert le panneau) ; plus de `chooseSport` au toucher du vélo.
  - Vestiaire ouvert : `#garage-spots` désactivé (`inert`), `#garage-dress-catcher` montré et relié à `DressGesture` (le rectangle du personnage vient de `view.rects().rider`) ; l'adaptateur de `DressingDeps.view.setFocus(f)` appelle `GarageView.setFocus(f, 1 − largeur du panneau / largeur de la scène, reducedMotion || view.slow)`.
  - Vélo / Course au vestiaire : `chooseSport` passe par `w.devicesView.chooseSport` ; `GarageView.setSport` doit montrer l'autre personnage **à la place du vestiaire** (dernière image du metteur en scène), en `model` — à vérifier, corriger dans `garage-view.ts` si le coureur apparaît au mur.
  - `ClosetAccess` est exporté par `src/app/garage-dressing.ts` ; `progress-kit` le construit avec `closetContent`, `wear`, `take`, `withFigure` et `w.wardrobe.current`.
  - Fermer le vestiaire sur : départ (`w.departureStage.depart`), accueil caché (`sync`), `detach` de la scène, `hashchange`.
  - `w.wardrobe.on('changed')` et `w.progressChanged` → `dressing.refresh()`.
  - `progress-kit` : `openCloset('outfit')` → `w.openGarageWardrobe?.()` vrai : fermer l'écran Progression ; sinon `closet.show('outfit')`. `closet-screen` : l'onglet « Ma tenue » appelle `openOutfit?.()` et ferme le dialogue s'il rend vrai.
- [ ] **Step 2 :** `npx vitest run`, `npx tsc --noEmit`, `npx eslint src` → PASS ; `npm run build` ; vérifier que le budget de lancement passe (`npm run budget` ou l'étape de CI équivalente, voir `package.json`).
- [ ] **Step 3 : essai à la main** (`npx vite --port 5391`, Chrome, 1280 × 800 puis 844 × 390) : penderie → il s'avance, panneau, une pièce, son geste, rotation au doigt, toucher ailleurs ferme ; vélo → matériel vélo ; « Vestiaire » de la Progression → garage ; ancien menu → ancien écran. Captures dans le scratchpad.
- [ ] **Step 4 :** commit « Garage : le vestiaire et le matériel branchés, la progression y mène ».

### Task 10 : scénarios de bout en bout, nouveauté, documentation, PR

**Files :**
- Modify : `tools/e2e/scenarios/garage.cjs`, `tools/e2e/scenarios/progress.cjs`, `docs/design/accueil-garage.md`, `docs/design/defis.md`
- Create : `src/domain/whatsnew/catalog/2026-12-15-vestiaire-au-garage.ts`

- [ ] **Step 1 : `garage.cjs`** : liste des objets `wardrobe,board,trophies,poster,computer,rider` (accueil et retour) ; le placard devient : vélo → `#garage-gear[data-open]`, lignes `trainer:disconnected,hr:disconnected`, rien ne dépasse ; chaussures → `treadmill,footpod,hr` ; « Ajouter » la ceinture depuis le vélo (trainer simulé, comme aujourd'hui) ; penderie → `#garage-wardrobe[data-open]`, panneau dans l'écran sans défilement, `__moulinetteGarage.frame` à `SPOTS.dressing` et `act` `model` ; porter une pièce → `localStorage['mamoulinette.wardrobe']` la contient, toujours là après rechargement ; Homme / Femme ; Vélo / Course change `homeSport` ; emplacement « Cadre » ; toucher hors du personnage ferme, il revient au mur.
- [ ] **Step 2 : `progress.cjs`** : « Vestiaire » de la Progression ouvre `#garage-wardrobe` (garage `ready`) ou l'ancien écran (garage `failed`) ; un niveau en attente : essayer une offre (la tenue enregistrée ne change pas), « Plus tard » (inchangée), « Je la prends » (enregistrée) ; en ancien menu, l'ancien écran s'ouvre ; « Ma tenue » de l'écran des défis mène au garage.
- [ ] **Step 3 : nouveauté**

```ts
import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Le vestiaire s’ouvre dans ton garage',
  text: 'Touche la penderie : ton coureur s’avance, tu l’habilles en le voyant bouger, et tu essaies les pièces d’un niveau avant de choisir.',
  icon: 'layers',
  target: 'home',
  featured: true,
} satisfies CatalogEntry;
```

Vérifier les valeurs permises de `icon` et `target` dans `src/domain/whatsnew/entries.ts` (adapter à l'existant) ; une seule `featured` du lot. `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` → PASS.
- [ ] **Step 4 : docs** : `accueil-garage.md` (penderie à la place du placard dans le plan et les gestes, matériel au vélo et aux chaussures, vestiaire, décision du 15/12) ; `defis.md` (le vestiaire se fait au garage, l'écran reste le secours).
- [ ] **Step 5 :** commit, `git push -u origin vestiaire-garage`, PR **vers `main`** (jamais `--auto`), corps : résumé, captures, « entrée de nouveauté ajoutée : Le vestiaire s'ouvre dans ton garage », ce que Playwright ne voit pas (glissements, respiration, gestes : à vérifier sur appareil), fin `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 6 :** lire la CI : `e2e (résultat)` et les cinq profils (desktop, mac, pixel9, iphone13, ipad) verts ; un échec se corrige sur la branche (`superpowers:systematic-debugging`), sans contournement.
