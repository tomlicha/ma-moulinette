# Immeubles de Montréal (tour 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Des plex et des immeubles de Montréal qu'on reconnaît, à la place des boîtes à bandes de fenêtres.

**Architecture:** Des règles pures (`city-layout.ts`) transforment chaque emprise relevée en une liste de pièces ; `city-parts.ts` donne une géométrie par sorte de pièce ; `city-buildings.ts` les assemble en un maillage instancié par sorte ; `nearby-instances.ts` ne dessine les détails qu'autour du cycliste, sans ajouter d'appels de dessin.

**Tech Stack:** TypeScript, three.js r186 (`three/webgpu`), vitest.

**Spec:** docs/superpowers/specs/2026-12-24-montreal-immeubles-design.md

## Global Constraints

- Tout dans `src/render/world/` ; un test à côté de chaque module ; rien dans `main.ts` ni le paquet d'entrée.
- Un maillage instancié par sorte de pièce, jamais par immeuble.
- Placement reproductible (tiré du lieu, `hash` de `building-parts.ts`).
- Aucun coin de mur à moins de `ROAD_HALF + 2` d'une route ; Mont-Tremblant et les autres parcours inchangés.
- Détails (portes, escaliers, balcons) : autour du cycliste seulement. Murs, toits, corniches, fenêtres : partout.
- Neige d'hiver (`coverWithSnow`, `ROOF_SNOW`) sur les matières de la ville, comme aujourd'hui.
- Coût sur `shot=ride&course=montreal` (d = 500, 9000, 11000) : au plus +250 000 triangles et +12 appels de dessin.

## Review Focus

- Terrain en pente : une porte ou un escalier qui flotte ou s'enterre (chaque logement a son propre pied).
- Façade très longue (150 m) : des logements de 6 à 9 m, pas une paroi ni des centaines de pièces.
- Immeuble d'un étage : ni escalier ni porte à l'étage dans le vide.
- Façade tout près de la route : aucun escalier qui déborde sur la chaussée.
- Immeuble d'angle : les portes regardent la route la plus proche, pas la cour.

## File Structure

| Fichier | Rôle |
|---|---|
| `src/render/world/city-layout.ts` | Règles : sorte d'immeuble, logements, façade sur rue, liste des pièces |
| `src/render/world/city-parts.ts` | Géométries unitaires des pièces |
| `src/render/world/city-buildings.ts` | Assemble les maillages instanciés |
| `src/render/world/nearby-instances.ts` | Ne garde que les instances proches |
| `src/render/world/world.ts` | Branche `NearbyInstances` |

Repère d'une pièce de façade : origine au pied, sur le plan du mur, `+z` vers l'extérieur, `x` le long de la façade.

---

### Task 1: Volumes (`city-layout.ts`)

**Files:** Create `src/render/world/city-layout.ts`, `src/render/world/city-layout.test.ts`.

**Interfaces:**
- Consumes: `CityBuilding` (`domain/course/courses/montreal-city`), `hash`.
- Produces:
  ```ts
  export type BuildingKind = 'house' | 'plex' | 'block';
  export type PartName = 'wall' | 'trim' | 'windows' | 'gable' | 'door' | 'stair' | 'balcony';
  export interface Placement { part: PartName; x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; color: number }
  export interface Site { groundAt(x: number, z: number): number; baseY: number; distToRoad(x: number, z: number): number }
  export function kindOf(b: CityBuilding): BuildingKind;
  export function bayCount(faceM: number): number;
  export function streetFace(b: CityBuilding, distToRoad: Site['distToRoad']): 0 | 1 | 2 | 3;
  export function partsOf(b: CityBuilding, site: Site): Placement[];
  ```

Valeurs : `house` = `!flat && wallM <= 7` ; `plex` = sinon, `wallM <= 10.5 && w * d <= 600` ; `block` = le reste. `bayCount = max(1, round(faceM / 7.5))`. Étages : `max(1, round(wallM / 3.1))`, de hauteur égale. Faces 0..3 : normales locales `+z, +x, -z, -x`. `yaw` est la rotation three.js autour de y (`-b.angle` pour la face 0).

- [ ] **Step 1: Tests**

```ts
const b = (o: Partial<CityBuilding> = {}): CityBuilding => ({ x: 0, z: 0, w: 22, d: 12, angle: 0, wallM: 9.5, wall: -1, flat: false, ...o });
const flatSite = { groundAt: () => 0, baseY: -0.5, distToRoad: (_x: number, z: number) => Math.abs(z - 20) };
const of = (list: Placement[], part: PartName) => list.filter((p) => p.part === part);

it('classe : maison basse à pans, plex, grand immeuble', () => {
  expect(kindOf(b({ wallM: 6 }))).toBe('house');
  expect(kindOf(b())).toBe('plex');
  expect(kindOf(b({ wallM: 20, flat: true }))).toBe('block');
  expect(kindOf(b({ w: 60, d: 30, flat: true }))).toBe('block');
});
it('coupe une façade en logements de 6 à 9 m', () => {
  for (const w of [12, 22, 71.5, 150]) expect(w / bayCount(w)).toBeGreaterThanOrEqual(6), expect(w / bayCount(w)).toBeLessThanOrEqual(9);
});
it('choisit la façade la plus proche de la route', () => {
  expect(streetFace(b(), flatSite.distToRoad)).toBe(0);
  expect(streetFace(b(), (x) => Math.abs(x + 30))).toBe(3);
});
it('un plex : un mur par logement, toit plat à corniche, sans pignon', () => {
  const p = partsOf(b(), flatSite);
  expect(of(p, 'wall')).toHaveLength(3);
  expect(of(p, 'gable')).toHaveLength(0);
  expect(of(p, 'trim').length).toBeGreaterThanOrEqual(3);
  expect(of(p, 'windows').length).toBeGreaterThanOrEqual(3 * 3 * 2);
});
it('réserve le pignon aux maisons basses', () => expect(of(partsOf(b({ wallM: 6, w: 10 }), flatSite), 'gable')).toHaveLength(1));
it('pose chaque logement sur son propre sol', () => {
  const p = partsOf(b(), { ...flatSite, groundAt: (x) => x * 0.1, baseY: -2 });
  const tops = of(p, 'wall').map((w) => w.y + w.sy);
  expect(new Set(tops.map((t) => t.toFixed(1))).size).toBe(3);
});
it('est reproductible', () => expect(partsOf(b(), flatSite)).toEqual(partsOf(b(), flatSite)));
```

- [ ] **Step 2:** `npx vitest run src/render/world/city-layout` → FAIL (module absent).
- [ ] **Step 3: Implémenter.** Les murs d'un logement vont de `baseY` à `groundAt(milieu de sa façade sur rue) + wallM`. Corniche (`trim`) de 0,45 m, débord 0,3 m, couleur par logement parmi `0x2f5d50, 0x7a2e2a, 0xf1e9d8, 0x3c4a63, 0x5a4632`. Soubassement (`trim`) au rez-de-chaussée des `block`, gris pierre `0x9a968c`. Brique : `b.wall >= 0` → `[0xb8664d, 0xb9b6ae, 0xc8c8c4, 0xd9b873][wall]` avec un léger écart de clarté par logement ; sinon plex parmi `0xb8664d, 0xa8553f, 0x9c4a3c, 0xc57b55, 0xd9b873, 0xb9b6ae` ; `block` de 1 500 m² et plus sans couleur relevée → brique jaune `0xd9b873`. Fenêtres (`windows`, une paire par logement, étage et face extérieure ; `sx` = largeur du logement).
- [ ] **Step 4:** `npx vitest run src/render/world/city-layout` → PASS.
- [ ] **Step 5:** Commit « Montréal : règles de découpage des immeubles ».

### Task 2: Détails sur rue (`city-layout.ts`)

**Files:** Modify `city-layout.ts`, `city-layout.test.ts`.

**Interfaces:** Produces, dans `partsOf` : `door`, `stair`, `balcony` ; `export const STAIR_CLEAR_M = ROAD_HALF + 4.5`.

Plex : par logement, une porte au rez-de-chaussée ; à partir de 2 étages et si la façade est à `STAIR_CLEAR_M` ou plus de l'axe, un escalier (`sy` = hauteur d'un étage) et la porte de l'étage en haut ; à partir de 3 étages, un balcon au dernier. `block` : une seule entrée (`door`, `sx` 2,2) au milieu de la façade sur rue. `house` : une porte. Couleurs de porte : `0x7a2e2a, 0x2f5d50, 0x3c4a63, 0xe8e2d4, 0x5a4632` ; fer des escaliers et balcons `0x2b2f36`.

- [ ] **Step 1: Tests**

```ts
it('un plex de trois étages : deux portes, un escalier et un balcon par logement', () => {
  const p = partsOf(b(), flatSite);
  expect(of(p, 'door')).toHaveLength(6);
  expect(of(p, 'stair')).toHaveLength(3);
  expect(of(p, 'balcony')).toHaveLength(3);
});
it('un seul étage : ni escalier ni porte à l’étage', () => {
  const p = partsOf(b({ wallM: 3.5, flat: true }), flatSite);
  expect(of(p, 'stair')).toHaveLength(0);
  expect(of(p, 'door').every((d) => d.y < 0.3)).toBe(true);
});
it('pas d’escalier quand la façade touche presque la route', () => {
  expect(of(partsOf(b(), { ...flatSite, distToRoad: (_x, z) => Math.abs(z - 13) }), 'stair')).toHaveLength(0);
});
it('portes et escaliers au sol de leur logement', () => {
  const site = { ...flatSite, groundAt: (x: number) => x * 0.1, baseY: -2 };
  for (const s of of(partsOf(b(), site), 'stair')) expect(Math.abs(s.y - site.groundAt(s.x, s.z))).toBeLessThan(0.3);
});
it('un grand immeuble a une entrée sur la rue', () => {
  const doors = of(partsOf(b({ w: 40, d: 30, wallM: 20, flat: true }), flatSite), 'door');
  expect(doors).toHaveLength(1);
  expect(doors[0]!.z).toBeGreaterThan(14.9);
});
```

- [ ] **Step 2:** lancer → FAIL. **Step 3:** implémenter. **Step 4:** PASS. **Step 5:** Commit « Montréal : portes, escaliers extérieurs et balcons ».

### Task 3: Géométries (`city-parts.ts`)

**Files:** Create `city-parts.ts`, `city-parts.test.ts`.

**Interfaces:** Produces `export function partGeometry(part: PartName): THREE.BufferGeometry` (attributs `position`, `normal`, `color`) ; `export const DETAIL_PARTS: ReadonlySet<PartName>` = `door, stair, balcony`.

`wall` : cube unité, pied en y = 0. `trim` : cube unité, pied en y = 0. `gable` : `gableGeometry()`. `windows` : deux fenêtres encadrées, largeur 1 (mise à l'échelle), hauteur 1,6, cadre à z = 0,06, verre à z = 0,09. `door` : 1,1 × 2,3, saillie ≤ 0,15. `stair` : volée le long de la façade avec palier et rampes, 2,8 de large, profondeur ≤ 1,2, hauteur des marches de 0 à 1 (mise à l'échelle par l'étage), garde-corps au-dessus. `balcony` : dalle et garde-corps, 2,4 × 0,8. Sommets blancs là où la couleur d'instance s'applique.

- [ ] **Step 1: Tests**

```ts
const tris = (p: PartName) => partGeometry(p).getAttribute('position').count / 3;
const box = (p: PartName) => { const g = partGeometry(p); g.computeBoundingBox(); return g.boundingBox!; };
it('a position, normale et couleur', () => { for (const p of ALL) for (const n of ['position', 'normal', 'color']) expect(partGeometry(p).getAttribute(n), `${p} ${n}`).toBeDefined(); });
it('reste léger', () => { expect(tris('windows')).toBeLessThanOrEqual(12); expect(tris('door')).toBeLessThanOrEqual(40); expect(tris('stair')).toBeLessThanOrEqual(300); expect(tris('balcony')).toBeLessThanOrEqual(100); });
it('dépasse peu du mur', () => { expect(box('windows').max.z).toBeLessThanOrEqual(0.1); expect(box('door').max.z).toBeLessThanOrEqual(0.15); expect(box('stair').max.z).toBeLessThanOrEqual(1.2); expect(box('stair').min.z).toBeGreaterThanOrEqual(0); });
it('pose l’escalier au sol', () => expect(box('stair').min.y).toBeCloseTo(0));
```

- [ ] **Step 2:** FAIL. **Step 3:** implémenter (boîtes fondues par `mergeGeometries`). **Step 4:** PASS. **Step 5:** Commit « Montréal : pièces des façades ».

### Task 4: Assemblage (`city-buildings.ts`)

**Files:** Modify `city-buildings.ts`, `city-buildings.test.ts` (les tests de `windowRowGeometry` et `bandsOf` disparaissent avec elles).

**Interfaces:**
- Consumes: `partsOf`, `partGeometry`, `DETAIL_PARTS`.
- Produces: `buildCityBuildings` (signature inchangée) ; chaque maillage a `name = 'city-<part>'` et `userData.nearby = DETAIL_PARTS.has(part)` ; `group.userData.buildings` = nombre d'immeubles.

- [ ] **Step 1: Tests** : un maillage instancié par sorte, au plus 7 ; `city-wall` compte plus de 1 000 ; `clearings.length === group.userData.buildings` ; aucun coin de `city-wall`, `city-stair`, `city-balcony` à moins de `ROAD_HALF + 2` d'une route (`city-stair` et `city-balcony` : `ROAD_HALF + 1`) ; rien sur une emprise prise ; rien sans Montréal ; `userData.nearby` vrai pour les portes, escaliers, balcons seulement.
- [ ] **Step 2:** FAIL. **Step 3:** implémenter ; les tranches restent sous 5 ms (`yield` tous les 40 immeubles) ; ombres portées : murs, corniches, pignons, escaliers. **Step 4:** PASS. **Step 5:** Commit « Montréal : les nouveaux immeubles dans le monde ».

### Task 5: Détails proches (`nearby-instances.ts`, `world.ts`)

**Files:** Create `nearby-instances.ts`, `nearby-instances.test.ts` ; Modify `world.ts` (vers `GroundedInstances`).

**Interfaces:** Produces `export class NearbyInstances { constructor(meshes: readonly THREE.InstancedMesh[], reachM: number); update(x: number, z: number): void }` : recompacte matrices et couleurs ; ne recalcule qu'après 20 m.

- [ ] **Step 1: Tests**

```ts
// trois instances en x = 0, 100, 1000, de couleurs distinctes
const n = new NearbyInstances([mesh], 220);
n.update(0, 0); expect(mesh.count).toBe(2);
n.update(1000, 0); expect(mesh.count).toBe(1); // et sa matrice et sa couleur sont celles de x = 1000
n.update(0, 0); expect(mesh.count).toBe(2); // rien n'est perdu
n.update(5, 0); // sous 20 m : pas de recalcul (needsUpdate inchangé)
```

- [ ] **Step 2:** FAIL. **Step 3:** implémenter ; dans `world.ts`, les maillages `userData.nearby` vont à `NearbyInstances(…, 220)`, les autres à `GroundedInstances`. **Step 4:** `npx vitest run src/render/world` et `npx tsc --noEmit` → PASS. **Step 5:** Commit « Montréal : détails dessinés autour du cycliste ».

### Task 6: Boucle à l'image, mesures, livraison

**Files:** Create `src/domain/whatsnew/catalog/2026-12-24-montreal-plex.ts` ; Modify `docs/design/vraies-routes.md`, `docs/performance.md`.

- [ ] **Step 1:** Boucle `design-iteratif` : photos de plex de Montréal ; captures d = 500, 6000, 9000, 10200, 11000 et vues de près ; liste des défauts ; corriger (test d'abord pour toute règle) jusqu'à liste vide.
- [ ] **Step 2:** Mesurer triangles et appels de dessin avant (`origin/main`) et après ; tenir le budget des contraintes ; écrire dans `docs/performance.md`, en disant que le temps d'image n'a pas été mesuré sur carte graphique.
- [ ] **Step 3:** Entrée de nouveauté (`kind: 'improved'`) ; mettre à jour la section « La ville » de `vraies-routes.md`.
- [ ] **Step 4:** `npm run test && npm run lint && npm run typecheck && npm run build && npm run budget` → tout passe.
- [ ] **Step 5:** Relire le diff, pousser, ouvrir la PR avec le modèle ; la CI joue `montreal` sur les cinq appareils.
