# Plan : repérer le meneur d'une séance de groupe

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Les membres d'une séance de groupe repèrent le meneur : couronne néon, nom à médaillon, chevron quand il sort du champ.

**Architecture:** `GroupSession` dit qui marquer ; la vue 3D reçoit ce numéro, pose la couronne (sprite) et dit s'il est hors champ ; le HUD dessine le médaillon sur son nom et place le chevron en HTML, hors des panneaux.

**Tech Stack:** TypeScript, `three/webgpu` (repli WebGL), DOM sans cadre, Vitest (environnement Node, pas de DOM), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-meneur-couronne-design.md`

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; branchement dans `src/composition/`. La vue 3D ne lit pas `GroupSession`.
- Couleur du meneur : `#FF5A1F`, cœur blanc. Pas de `ShaderMaterial`.
- Marqueur seulement pendant une séance de groupe qui roule, et jamais pour le meneur lui-même. Rien pour le mode « Suivre ».
- Le meneur garde sa place dans le peloton (`group-formation.ts` inchangé).
- Le nom d'un autre joueur entre par `textContent`, jamais comme HTML.
- Une entrée de nouveauté ; `docs/design/groupe.md` complété ; e2e sur les profils de CLAUDE.md, les manquants dits.
- Chaque commit se termine par les lignes d'attribution de la session.

## Review Focus

1. Le meneur disparaît (déconnexion, coureur oublié par le client) : couronne et chevron s'effacent. → tâche 3.
2. Je perds la connexion (plus de numéro dans la salle) : personne n'est marqué, surtout pas moi si je suis le meneur. → tâche 1.
3. Le créateur part : le marqueur suit le nouveau meneur, ou disparaît si c'est moi. → tâche 1.
4. Le meneur est pile au bord de l'écran : le chevron et la couronne ne clignotent pas. → tâche 3.
5. Petit écran chargé, sans place libre : le chevron reste à l'écran. → tâche 5.

---

### Task 1 : Qui marquer

**Files:** Modify `src/app/group-session.ts`, `src/composition/wiring.ts`, `src/composition/ride.ts` (à côté de `w.ridersHere`, l.31), `src/composition/online.ts` (à côté de `w.ridersHere`, l.145). Test `src/app/group-session.test.ts`.

**Interfaces:**
- Produces : `GroupSession.get markedLeaderSlot(): number | undefined` ; `Wiring.leaderSlot: () => number | undefined` (par défaut `() => undefined`, remplacé dans `online.ts` par `() => groups.markedLeaderSlot`).

- [ ] **Step 1 : test qui échoue** (avec `setup`, `answerPing`, `state` du fichier)

```ts
it('marque le meneur pour les autres, seulement quand la séance roule', () => {
  const { session, answerPing, state } = setup(0, 1);
  session.handle({ type: 'groupState', group: state({ leader: 2, members: [{ slot: 2, name: 'Lucie' }, { slot: 1, name: 'Léa' }] }) });
  expect(session.markedLeaderSlot).toBeUndefined(); // pas encore partie
  session.handle({ type: 'groupState', group: state({ t0: 1_000_000 - 1000, leader: 2 }) });
  answerPing();
  expect(session.markedLeaderSlot).toBe(2);
  session.handle({ type: 'groupMembers', id: 'g1', members: [{ slot: 1, name: 'Léa' }], leader: 1 });
  expect(session.markedLeaderSlot).toBeUndefined(); // c'est moi
});
it('sans numéro dans la salle, ne marque personne', () => {
  const { session, answerPing, state } = setup(0, null);
  session.handle({ type: 'groupState', group: state({ t0: 1_000_000 - 1000, leader: 2 }) });
  answerPing();
  expect(session.markedLeaderSlot).toBeUndefined();
});
```

- [ ] **Step 2 :** `npx vitest run src/app/group-session` → échec (`markedLeaderSlot` absent).
- [ ] **Step 3 :** écrire le getter (`running`, numéro connu, `leader !== moi`) et le branchement `leaderSlot`.
- [ ] **Step 4 :** `npx vitest run src/app/group-session` puis `npm run typecheck` → réussis.
- [ ] **Step 5 :** commit `feat: dire quel meneur marquer`.

### Task 2 : La couronne

**Files:** Create `src/shared/leader-color.ts`, `src/render/riders/leader-crown.ts`, `src/render/riders/leader-crown.test.ts`.

**Interfaces:**
- Produces : `LEADER_COLOR = '#FF5A1F'` ; `crownSize(distanceM: number): { side: number; lift: number; bob: number }` ; `class LeaderCrown { readonly object: THREE.Sprite; constructor(texture?: THREE.Texture); update(dtS: number, head: THREE.Vector3 | undefined, eye: THREE.Vector3): number | undefined; dispose(): void }` (`update` rend la hauteur, dans le monde, du haut de la couronne : `sprite.y + 0,42 × side`).

Valeurs : `k = borne(distance / 8, 1, 7)`, `side = 0,72 k`, `lift = 0,3 + 0,08 k + 0,34 × side`, `bob = 0,03 k` (oscillation `sin(2,4 t)`). La borne passe de 5 (prototype) à 7 pour que la couronne reste lisible à 55 m.

- [ ] **Step 1 : tests qui échouent** (`new THREE.Texture()` : Node n'a pas de canevas)

```ts
it('garde sa taille de près, grandit avec la distance, jusqu’à une borne', () => {
  expect(crownSize(2).side).toBeCloseTo(0.72);
  expect(crownSize(40).side).toBeCloseTo(3.6);
  expect(crownSize(500).side).toBeCloseTo(5.04);
});
it('se pose au-dessus de la tête et donne son sommet', () => {
  const crown = new LeaderCrown(new THREE.Texture());
  const top = crown.update(0, new THREE.Vector3(10, 1.5, 0), new THREE.Vector3(2, 1.5, 0))!;
  expect(crown.object.visible).toBe(true);
  expect(crown.object.position.y).toBeCloseTo(1.5 + crownSize(8).lift);
  expect(top).toBeCloseTo(crown.object.position.y + 0.42 * 0.72);
});
it('disparaît sans tête à coiffer', () => {
  const crown = new LeaderCrown(new THREE.Texture());
  expect(crown.update(0, undefined, new THREE.Vector3())).toBeUndefined();
  expect(crown.object.visible).toBe(false);
});
```

- [ ] **Step 2 :** `npx vitest run src/render/riders/leader-crown` → échec (module absent).
- [ ] **Step 3 :** écrire le module. Sprite `transparent`, `depthWrite: false`, `toneMapped: false`. La texture par défaut est un canevas 512 × 512 créé à la construction, avec ce dessin :

```ts
const CROWN = [[96, 366], [72, 150], [176, 244], [256, 112], [336, 244], [440, 150], [416, 366]] as const;
function drawCrown(c: CanvasRenderingContext2D, color: string): void {
  const path = () => { c.beginPath(); CROWN.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); c.closePath(); };
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.save(); c.shadowColor = 'rgba(12,8,28,.85)'; c.shadowBlur = 34; c.strokeStyle = 'rgba(12,8,28,.34)'; c.lineWidth = 58; path(); c.stroke(); c.restore();
  c.save(); c.shadowColor = color; c.strokeStyle = color;
  for (const [blur, width] of [[60, 34], [30, 34], [12, 32]] as const) { c.shadowBlur = blur; c.lineWidth = width; path(); c.stroke(); }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 10; path(); c.stroke();
}
```

- [ ] **Step 4 :** même commande → 3 tests réussis.
- [ ] **Step 5 :** commit `feat: couronne néon du meneur`.

### Task 3 : Où est le meneur

**Files:** Modify `src/render/riders/others.ts`, `others.test.ts`. Create `src/render/riders/leader-sight.ts`, `leader-marker.ts` et leurs tests.

**Interfaces:**
- Consumes : `LeaderCrown` (tâche 2).
- Produces, dans `OthersLayer` : `place(dtS, riders, self, lanes?, keep?: number)` (le numéro `keep` est dessiné même hors des `MAX_SHOWN` plus proches, s'il est à moins de `SHOW_WITHIN_M`) ; `headOf(slot: number, out: THREE.Vector3): THREE.Vector3 | undefined` (nœud `head` du modèle) ; `tags(placed, camera, width, height, leader?: { slot: number; topY: number })` avec `RiderTag.leader?: true` (le nom du meneur passe en premier au désencombrement, à la hauteur `topY`, sans limite `TAG_WITHIN_M`).
- Produces : `interface LeaderBeacon { name: string; distanceM: number; bearingDeg: number }` ; `LeaderSight.look(leader: { name: string; x: number; y: number; z: number } | undefined, drawn: boolean, self: { x: number; z: number }, camera: THREE.Camera): LeaderBeacon | undefined` (défini seulement hors champ) ; `LeaderMarker.update(dtS, slot: number | undefined, riders: readonly RemoteRiderView[], others: Pick<OthersLayer, 'headOf'>, self: THREE.Vector3, camera: THREE.Camera): { tag?: { slot: number; topY: number }; beacon?: LeaderBeacon }` et `LeaderMarker.object`.

Règles de `LeaderSight` : cap = `atan2(x, -z)` dans le repère de la caméra, en degrés ; distance à plat depuis `self`. Sort du champ si `!drawn`, profondeur `z > -0,5`, `|x| > 1` ou `|y| > 1,1` (écran normalisé) ; n'y revient que si `drawn`, devant, `|x| < 0,9` et `|y| < 1`. Un meneur devant mais à plus de 220 m, non dessiné, a donc un chevron en haut.

- [ ] **Step 1 : tests qui échouent** (`camera()` et `at()` de `others.test.ts` : caméra vers +x, donc droite = +z)

```ts
// others.test.ts
it('le nom du meneur ne cède jamais sa place, même loin et masqué', () => {
  const tags = layer.tags([at(1, 20), at(2, 160, 0, 160)], camera(), 1000, 500, { slot: 2, topY: 2 });
  expect(tags[0]).toMatchObject({ slot: 2, leader: true });
});
// leader-sight.test.ts
const who = (x: number, z = 0) => ({ name: 'Lucie', x, y: 1.5, z });
const self = { x: 0, z: 0 };
it('rien quand il est à l’écran', () => expect(new LeaderSight().look(who(20), true, self, camera())).toBeUndefined());
it('dit le cap et la distance : derrière, à droite', () => {
  expect(Math.abs(new LeaderSight().look(who(-40), true, self, camera())!.bearingDeg)).toBeCloseTo(180, 0);
  const right = new LeaderSight().look(who(0, 30), true, self, camera())!;
  expect(right.bearingDeg).toBeCloseTo(90, 0);
  expect(right.distanceM).toBeCloseTo(30);
});
it('ne clignote pas au bord', () => {
  const sight = new LeaderSight();
  const cam = camera(); // demi-champ horizontal ≈ 44,6°, soit z ≈ 19,7 à x = 20
  expect(sight.look(who(20, 18.7), true, self, cam)).toBeUndefined(); // |x| ≈ 0,95, encore dedans
  expect(sight.look(who(20, 22), true, self, cam)).toBeDefined();
  expect(sight.look(who(20, 18.7), true, self, cam)).toBeDefined(); // reste dehors
  expect(sight.look(who(20, 15), true, self, cam)).toBeUndefined();
});
// leader-marker.test.ts
it('s’efface quand le meneur n’est plus reçu', () => {
  const marker = new LeaderMarker(new LeaderCrown(new THREE.Texture()), new LeaderSight());
  const out = marker.update(0, 2, [], { headOf: () => undefined }, new THREE.Vector3(), camera());
  expect(out).toEqual({});
  expect(marker.object.visible).toBe(false);
});
```

Ajouter dans `others.test.ts`, avec ses modèles factices, un test de `place` : 17 coureurs, `keep` = le plus lointain (moins de 220 m) → il est dans le résultat et `headOf` le trouve.

- [ ] **Step 2 :** `npx vitest run src/render/riders` → les nouveaux échouent.
- [ ] **Step 3 :** écrire les trois changements. `LeaderMarker` : position d'un meneur non dessiné = `r.point.x`, `self.y`, `r.point.z` ; constructeur `(crown = new LeaderCrown(), sight = new LeaderSight())`.
- [ ] **Step 4 :** même commande → tout réussit.
- [ ] **Step 5 :** commit `feat: suivre le meneur du regard`.

### Task 4 : Dans la vue et sur son nom

**Files:** Modify `src/render/ride-view.ts` (boucle d'image, l.832 à 850), `src/ui/ride/rider-tags.ts`, `src/ui/ride/sortie.css` (après `.rider-tag.far`), `src/composition/hud.ts` (bloc `ready`).

**Interfaces:**
- Consumes : `LeaderMarker`, `RiderTag.leader`, `Wiring.leaderSlot`.
- Produces : `RideView.setLeader(source: () => number | undefined): void` ; `RideView.onLeader?: (beacon: LeaderBeacon | undefined) => void`.

- [ ] **Step 1 :** dans `RideView`, ajouter `marker.object` à la scène, puis dans la boucle : passer le numéro à `others.place` ; après `this.camera.updateMatrixWorld()`, appeler `marker.update`, passer son `tag` à `others.tags` et son `beacon` à `onLeader`. Libérer la couronne dans `dispose()`.
- [ ] **Step 2 :** `RiderTags` : classe `leader` et `<span class="rider-tag-crown" aria-hidden="true">` (médaillon `#FF5A1F` de 18 px, couronne blanche : `M-7 6-8.5-5-3.5-.5 0-7.5 3.5-.5 8.5-5 7 6Z`, `viewBox="-12 -12 24 24"`) devant le nom ; un meneur n'est jamais `far`. La couronne remonte son étiquette : pour qu'elle ne passe pas sous le panneau de puissance, son bas reste au moins 30 px sous `#hud .hud-center`.
- [ ] **Step 3 :** `hud.ts` : `v.setLeader(() => w.leaderSlot())`.
- [ ] **Step 4 :** `npm run typecheck && npm run lint && npx vitest run src/render src/ui/ride` → réussis.
- [ ] **Step 5 :** commit `feat: couronner le meneur dans la vue 3D`.

### Task 5 : Le chevron hors champ

**Files:** Create `src/ui/ride/leader-chevron-model.ts`, `leader-chevron-model.test.ts`, `leader-chevron.ts`. Modify `sortie.css`, `src/composition/hud.ts`.

**Interfaces:**
- Consumes : `LeaderBeacon`, `RideView.onLeader`, `formatGap` (`render/riders/others-model`, signe retiré), `LEADER_COLOR`.
- Produces : `interface Box { x: number; y: number; w: number; h: number }` ; `placeChevron(bearingDeg: number, width: number, height: number, obstacles: readonly Box[]): { x: number; y: number; labelX: number; labelY: number }` ; `turnTo(fromDeg: number, toDeg: number): number` (l'angle équivalent à `toDeg` le plus proche de `fromDeg`) ; `class LeaderChevron { constructor(ride: HTMLElement, o?: { now?: () => number }); set(beacon: LeaderBeacon | undefined): void }`.

- [ ] **Step 1 : tests qui échouent**

```ts
it('derrière : en bas, au-dessus du bandeau', () => {
  const p = placeChevron(180, 844, 390, [{ x: 0, y: 315, w: 844, h: 75 }]);
  expect(p.x).toBeCloseTo(422);
  expect(p.y + 23).toBeLessThanOrEqual(310);
  expect(p.labelY).toBeLessThan(p.y);
});
it('à droite : contre le panneau, pas dessus', () => {
  const p = placeChevron(90, 844, 390, [{ x: 670, y: 52, w: 168, h: 244 }]);
  expect(p.x + 23).toBeLessThanOrEqual(665);
  expect(p.x).toBeGreaterThan(600);
});
it('sans place libre, reste à l’écran', () => {
  const p = placeChevron(45, 844, 390, [{ x: 0, y: 0, w: 844, h: 390 }]);
  for (const [v, max] of [[p.x, 844], [p.y, 390]]) { expect(v).toBeGreaterThanOrEqual(31); expect(v).toBeLessThanOrEqual(max - 31); }
});
it('tourne par le plus court', () => { expect(turnTo(350, 10)).toBe(370); expect(turnTo(-170, 170)).toBe(-190); });
```

- [ ] **Step 2 :** `npx vitest run src/ui/ride/leader-chevron` → échec.
- [ ] **Step 3 :** le placement part du bord et revient vers le centre ; sans place, il recommence sans les panneaux :

```ts
const clear = (cx: number, cy: number, w: number, h: number, boxes: readonly Box[]) =>
  cx - w / 2 >= 8 && cy - h / 2 >= 8 && cx + w / 2 <= width - 8 && cy + h / 2 <= height - 8 &&
  !boxes.some((b) => cx + w / 2 > b.x - 5 && cx - w / 2 < b.x + b.w + 5 && cy + h / 2 > b.y - 5 && cy - h / 2 < b.y + b.h + 5);
const dx = Math.sin((bearingDeg * Math.PI) / 180), dy = -Math.cos((bearingDeg * Math.PI) / 180);
for (const boxes of [obstacles, []]) {
  for (let t = Math.max(width, height); t > 40; t -= 3) {
    const x = width / 2 + dx * t, y = height * 0.56 + dy * t;
    const labelX = x - dx * 52, labelY = y - dy * 44;
    if (clear(x, y, 46, 46, boxes) && clear(labelX, labelY, 58, 34, boxes)) return { x, y, labelX, labelY };
  }
}
return { x: width / 2, y: height / 2, labelX: width / 2, labelY: height / 2 - 44 };
```

- [ ] **Step 4 :** même commande → réussis.
- [ ] **Step 5 : la vue.** `LeaderChevron` ajoute à `ride` un `div.leader-beacon` (`aria-hidden`, `z-index: 2`, sans toucher) avec le chevron (SVG 56 px, pointe en bas, `M-18-8 0 10 18-8`, trait orange de 12 et cœur blanc de 3,5, lueur en `drop-shadow`) et le nom sur la distance. Rotation = `turnTo(précédent, cap + 180)` ; déplacement lissé par `transition` CSS de 0,12 s. Panneaux évités, mesurés au plus toutes les 500 ms, ceux de taille nulle écartés : `#hud .hud-p`, `#near`, `#crowd`, `#click-lost`, `#ride-menu-open`, `#ride-quick`, `#ride-gears`. Dans `hud.ts` : une instance sur `$('view').parentElement!`, et `v.onLeader = (b) => chevron.set(b)`.
- [ ] **Step 6 :** `npm run typecheck && npm run lint` → réussis ; commit `feat: chevron vers le meneur hors champ`.

### Task 6 : De bout en bout, nouveauté, documentation

**Files:** Modify `tools/e2e/scenarios/group.cjs` (après « Lucie à ma hauteur malgré son retard »), `docs/design/groupe.md` (après « Carrefours en groupe »). Create `src/domain/whatsnew/catalog/<date du jour>-repere-meneur.ts`.

- [ ] **Step 1 : scénario.** Étape « meneur en vue » : `.rider-tag.leader` contient « Lucie », `.leader-beacon` caché. Puis figer Lucie à ma position du moment (`sent.at(-1)`, renvoyée telle quelle à chaque tic) et attendre au plus 30 s. Étape « meneur séparé » : `.leader-beacon` visible, texte `/Lucie.*\d+ m/`, chevron et nom entièrement à l'écran et sans recouvrir les panneaux de la tâche 5. Capture `group-7-meneur-hors-champ`.
- [ ] **Step 2 :** `npm run e2e -- group --profile desktop`, puis `mac`, puis `pixel9` → aucune erreur. `iphone13` et `ipad` demandent WebKit : les lancer s'il est présent, sinon le dire dans le compte rendu. **Regarder les captures** : rien ne se recouvre sur le HUD de séance.
- [ ] **Step 3 : nouveauté** : `kind: 'new'`, `icon: 'people'`, `title: 'Repère ton meneur'`, `text: 'En séance de groupe, une couronne lumineuse désigne celui qui choisit la route, et un chevron te dit où le retrouver s’il sort de l’écran.'`, `satisfies CatalogEntry`.
- [ ] **Step 4 : documentation** : dans `groupe.md`, une sous-section « Repérer le meneur » qui reprend « Ce qu'on voit » et « Quand » de la spec.
- [ ] **Step 5 :** `npm test && npm run typecheck && npm run lint && npm run build && npm run budget` → réussis.
- [ ] **Step 6 :** commit `feat: repérer le meneur d'une séance de groupe (scénario, nouveauté, doc)`.
