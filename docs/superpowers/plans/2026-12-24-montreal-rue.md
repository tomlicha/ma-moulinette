# Montréal, la rue vivante — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** habiller la rue des tronçons de ville de Montréal : stationnement, bordure, trottoir, objets, jardins des plex.

**Architecture:** règles pures (`street-layout.ts`, jardins dans `city-layout.ts`), formes (`street-parts.ts`,
`city-parts.ts`), assemblage (`city-streets.ts`), rubans de sol dans `world.ts`. Instances proches par `NearbyInstances`.

**Tech Stack:** three.js r186 (`three/webgpu`), TypeScript, vitest.

**Spec:** docs/superpowers/specs/2026-12-24-montreal-rue-design.md

## Global Constraints

- Tronçons `'town'` des routes de la ville de Montréal seulement ; rien à moins de 22 m d'un carrefour.
- Coupe : stationnement 3,5–5,6 ; bordure 5,6–5,8 ; trottoir 5,8–7,6 (m depuis l'axe).
- Aucun objet à moins de 3,6 m de l'axe, ni dans une emprise d'immeuble.
- Au plus +80 000 triangles et +20 appels de dessin ; portée 220 m.
- Repère d'un objet de rue : `+z` dans le sens de la route, `+x` vers la chaussée, pied en y = 0.

## Review Focus

- Une autre route tout près (carrefour, voie double) : aucun objet de l'une sur la chaussée de l'autre.
- Immeuble tout près de la rue : ni abribus ni banc dans le mur.
- Forte pente (côte de la Polytechnique) : voitures inclinées comme la route, pas une roue en l'air.
- Arrêt d'autobus et station : pas de voiture garée devant.
- Plex de biais : une clôture ne mord jamais sur le trottoir.

---

### Task 1: `street-layout.ts` — qui va où

**Files:** Create `src/render/world/street-layout.ts`, test à côté.

**Interfaces — Produces:**
`type StreetPart = 'sedan'|'hatch'|'suv'|'bixi'|'shelter'|'bench'|'hydrant'|'mailbox'|'cones'|'steam'` ;
`interface Street { from: number; to: number; pointAt(s): {x,z}; headingAt(s): number; heightAt(s): number }` ;
`streetItems(street, free: (x, z, r) => boolean): StreetPlacement[]` où
`StreetPlacement = {part, x, y, z, yaw, pitch, color}` ; constantes `PARKING_OUT_M = 5.6`, `SIDEWALK_OUT_M = 7.6`.

- [ ] Tests (route droite) : chaque sorte apparaît sur 2 km ; voitures à |lat| 4,5, mobilier à 6,9 ; rien avant `from` ni après `to` ; `free` faux → rien ; aucune voiture à moins de 7 m d'un abribus ou d'une station du même côté ; même entrée → même liste ; en pente, `pitch` suit la route ; entre 30 et 75 % des places occupées.
- [ ] Rouge, puis implémentation (places de 6 m, tirage `hash`), vert, commit.

### Task 2: `street-parts.ts` — les formes

**Interfaces — Produces:** `streetGeometry(part: StreetPart): BufferGeometry` (couleurs par sommet, blanc = couleur d'instance) ; `STREET_SHADOWS: ReadonlySet<StreetPart>`.

- [ ] Tests : pour chaque sorte, pied à y ≥ -0,05, encombrement (largeur ≤ 2,1 m en x pour la bande de stationnement ; ≤ 0,9 m pour le mobilier du trottoir sauf l'abribus ≤ 1,5 m), moins de 400 triangles.
- [ ] Rouge, implémentation, vert, commit.

### Task 3: jardins des plex (`city-layout.ts`, `city-parts.ts`)

**Interfaces — Produces:** `PartName` gagne `'fence' | 'hedge'` (pelouse comprise), unités : largeur 1, profondeur 1, ajoutés à `DETAIL_PARTS`.

- [ ] Tests : plex à 14 m de l'axe → un jardin par logement, bord extérieur à ≥ 7,6 m ; à 9 m → aucun ; grand immeuble et maison → aucun ; passage devant la porte (aucun sommet de clôture en x ∈ ]-0,34, -0,16[ à z ≈ 1).
- [ ] Rouge, implémentation, vert, commit.

### Task 4: `city-streets.ts`, sol de la rue, poteaux

**Files:** Create `city-streets.ts` (+ test) ; modify `city-buildings.ts` (`userData.footprints`), `world.ts` (rubans, branchement), `roadside.ts` (poteaux et lampadaires à 6 m sur ces tronçons).

**Interfaces — Produces:** `cityStreetStretches(layout): {edge, from, to}[]` ; `buildCityStreets(layout, footprints, winter): Steps<THREE.Group>` (maillages `street-<part>`, `userData.nearby`).

- [ ] Tests : au plus 10 maillages, > 300 voitures, aucun coin d'objet à moins de 3,55 m d'un axe, aucun centre dans une emprise ; aucun hors de Montréal.
- [ ] Rouge, implémentation, `npx vitest run src/render` vert, commit.

### Task 5: boucle à l'image, mesures, livraison

- [ ] Skill design-iteratif : captures de près et en roulant (été et hiver), corrections.
- [ ] `tools/e2e/impact.cjs`, entrée de nouveauté, `docs/design/vraies-routes.md`, `docs/performance.md`.
- [ ] `npm run typecheck && npm run lint && npx vitest run && npm run build && npm run budget` ; relecture ; PR.
