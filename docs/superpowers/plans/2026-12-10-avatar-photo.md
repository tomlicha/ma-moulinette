# Avatar vers la photo (chaussures, mains, tête, casque, lunettes) — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** refaire cinq pièces de l'avatar généré pour approcher le réalisme de la photo de référence de Tom.

**Architecture:** chaque pièce reste produite par le générateur `tools/assets/` (maillage + zones `REGION` + poids sur les os) ; les pièces rigides sortent dans leur propre fichier, comme `running-shoe.ts`. Les détails fins se calculent dans `RegionMaterial` (TSL), sans texture. `npm run assets -- avatar runner garage` régénère les modèles.

**Tech Stack:** TypeScript, three.js (TSL / WebGPU), Vitest, Playwright (rendus jetables `lab/avatar.html`).

**Spec:** `docs/superpowers/specs/2026-12-10-avatar-photo-design.md`

## Global Constraints

- Pas de logo, ni tenue, ni vélo de marque ; réalisme de la photo, pas son look.
- Pas de texture image ; couleurs de tenue toujours réglables au vestiaire (zones `REGION`).
- `avatar.glb` ≤ 480 Kio (416 Kio aujourd'hui) : il est cloné pour chaque coureur, téléphones compris.
- Une pièce à la fois ; rendu côte à côte avec la photo (`lab/`, jamais commité) et accord de Tom avant la pièce suivante.
- Tests depuis PowerShell : `npx vitest run tools/assets src/render`.
- Pas d'e2e en local : la PR vers main les joue sur les cinq profils.

## Review Focus

- Debout (garage, `flat`) comme au pédalier : la chaussure ne flotte pas au-dessus de la pédale et ne s'y enfonce pas.
- Coureur à pied (`bare`, `runner.glb`) : mains nues sans gant, casquette inchangée.
- Ami du garage et coureurs croisés : même modèle, coloris d'équipe repeints sans trou de zone.
- Lunettes et casque n'entrent pas dans le visage quand la tête tourne (os `head` seul, rigide).
- Peau foncée et claire du vestiaire : la barbe reste lisible sans tache.

---

### Task 1: chaussure de route

**Files:** Create `tools/assets/road-shoe.ts`, `tools/assets/road-shoe.test.ts` ; Modify `tools/assets/avatar.ts` (`shoe()`, branche vélo).

**Interfaces:** Produces `addRoadShoe(b: MeshBuilder, m: Matrix4, skin: Skin): void` (talon en `x = -L/2`, pointe vers +x, dessous de la semelle à `y = 0`, symétrique en z) et `ROAD_SHOE_LENGTH = 0.28`.

- [ ] Test `road-shoe.test.ts` : semelle à `y≈0` épaisse ≤ 8 mm ; longueur `0.28 ± 0.01` ; cale sous la semelle (points `y < 0` limités au tiers avant) ; zones `sole`, `shoe`, `jersey` (bride), `eyewear` (molette) présentes ; volume signé > 0 ; ≤ 1500 triangles.
- [ ] Vérifier qu'il échoue (module absent).
- [ ] Écrire `addRoadShoe` : tige basse à facettes douces, semelle carbone fine qui remonte au talon, bride en travers du coup de pied, molette sur le côté extérieur, cale triangulaire.
- [ ] Brancher dans `shoe()` à la place du balayage actuel (même placement `ball`, `footPitch`) ; garder `rigid(bone('foot_'+s))`.
- [ ] Tests verts ; `npm run assets -- avatar garage` ; rendu `lab` pédale + gros plan + vue photo ; vérifier contact pédale.
- [ ] Montrer à Tom ; commit après accord.

### Task 2: mains gantées

**Files:** Create `tools/assets/hand.ts`, `tools/assets/hand.test.ts` ; Modify `tools/assets/avatar.ts` (retirer `hand()`, l'importer).

**Interfaces:** Produces `addHand(b: MeshBuilder, pose: Pose, s: 'l' | 'r', mirror: 1 | -1, bone: (name: string) => number, bare: boolean): void`.

- [ ] Test `hand.test.ts` sur `solvePose(BIKE_FIT, BIND_CRANK, …)` : quatre bouts de doigts distincts (écart ≥ 12 mm entre voisins), sous la ligne des jointures (enroulés sur la cocotte) ; `glove` présent sauf `bare` ; dernières phalanges en `skin` ; ≤ 2500 triangles par main.
- [ ] Vérifier l'échec.
- [ ] Écrire `addHand` : paume et dos du gant, quatre doigts à trois phalanges qui s'enroulent, pouce sous la cocotte, gant coupé à mi-doigt avec ourlet, dos ajouré (bande `jersey`).
- [ ] Tests verts ; `npm run assets -- avatar runner garage` ; rendus `lab` (main, vue photo) et coureur.
- [ ] Montrer à Tom ; commit après accord.

### Task 3: visage

**Files:** Modify `tools/assets/head.ts` (visage, oreilles), `src/render/core/asset-contract.ts` (zone `beard`), `src/render/core/region-material.ts` (grain de barbe), tests `tools/assets/head.test.ts` (nouveau), `src/render/riders/wardrobe-zones.test.ts`.

**Interfaces:** Produces `REGION.beard` ; sa couleur suit `skin` (même finition repeinte quand le vestiaire change la peau).

- [ ] Tests : zone `beard` présente sous la bouche et sur les joues basses, absente au-dessus des pommettes ; le vestiaire qui change `skin` change aussi `beard`.
- [ ] Vérifier l'échec.
- [ ] Visage plus anguleux (mâchoire et pommettes plus nettes, joues creusées), oreilles plus détachées ; zone `beard` ; dans `RegionMaterial`, pour `beard`, assombrir la couleur de peau par un bruit fin en espace objet.
- [ ] Tests verts ; régénérer ; rendus `face`, `face34`, vue photo, peau claire et foncée.
- [ ] Montrer à Tom ; commit après accord.

### Task 4: casque aéro

**Files:** Modify `tools/assets/head.ts` (`helmet`, `vents`, `helmetRegion`) ; test `tools/assets/head.test.ts`.

- [ ] Test : sommet du casque ≤ 22 mm au-dessus du crâne ; ≤ 4 aérations ; aucun point du casque à moins de 4 mm de la peau.
- [ ] Vérifier l'échec.
- [ ] Coque lisse et basse qui épouse le crâne, arrière tronqué, quatre petites ouïes avant, liseré `jersey` conservé.
- [ ] Tests verts ; régénérer ; rendus ; montrer ; commit après accord.

### Task 5: lunettes enveloppantes

**Files:** Modify `tools/assets/head.ts` (`glasses`), `src/render/core/asset-contract.ts` (finition `eyewear` : or, métallique), `region-material.ts` si un reflet de Fresnel est nécessaire ; test `head.test.ts`.

- [ ] Test : écran d'un seul tenant qui couvre les deux yeux et revient jusqu'aux tempes (largeur ≥ 0,95 × largeur du visage) ; monture seulement sur le haut ; pas de point de verre à moins de 8 mm du visage.
- [ ] Vérifier l'échec.
- [ ] Écran galbé d'une pièce, monture fine dessus, branches qui passent sous les sangles ; verre doré miroir.
- [ ] Tests verts ; régénérer ; rendus ; montrer ; commit après accord.

### Task 6: livraison

- [ ] Entrée de nouveauté `src/domain/whatsnew/catalog/2026-12-1x-cycliste-plus-vrai.ts` (`improved`) ; `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false`.
- [ ] `npm run typecheck`, `npm run lint`, `npx vitest run`, `npm run budget`.
- [ ] Supprimer `lab/` du suivi (jamais commité) ; pousser ; PR vers main ; lire la CI des e2e sur les cinq profils.
