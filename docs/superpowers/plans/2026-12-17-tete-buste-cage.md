# Tête et buste en cage lissée — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** remplacer le visage, le crâne, le cou et le buste des deux personnages (homme, femme) par des surfaces
modelées sur une cage lissée par subdivision, avec une peau nuancée, sans toucher à l'oreille, au casque, aux
lunettes ni aux membres.

**Architecture :** une cage (grille de quadrilatères, demi-cage miroir) est subdivisée (Catmull-Clark), convertie
en distance signée sur une grille, puis branchée comme une `Shape` dans les surfaces implicites existantes (`Body`,
`smin`) : la tête dans le repère de la tête, le buste dans le repère du tronc (le long de la colonne), le cou entre
les deux. Les ouvertures fines (paupières, narines, fente des lèvres) restent des découpes locales. Une teinte par
sommet (`_TINT`) nuance la peau dans `RegionMaterial`.

**Tech Stack :** TypeScript lancé par Node (`node --import ./tools/ts-resolve.mjs`), three.js (WebGPU, TSL),
glTF-Transform (`tools/assets/gltf.ts`), meshoptimizer, Vitest.

**Spec :** [docs/superpowers/specs/2026-12-17-tete-buste-cage-design.md](../specs/2026-12-17-tete-buste-cage-design.md)

## Global Constraints

- Worktree `C:\Users\Tom\projects\zwift-2-tete`, branche `tete-buste`. Jamais de `git switch` dans `zwift-2`.
- Tests depuis PowerShell : `npx vitest run <fichier>` dans le worktree.
- Ne jamais réécrire un fichier par `Get-Content`/`Set-Content` (accents détruits) : utiliser Edit/Write.
- **L'oreille ne change pas** : `ear()`, `EAR_C`, `EAR_FLARE` intouchés ; le test « intacte » de `head.test.ts` passe tel quel.
- Fixes : `EYE_C = [0.0315, 0.0112, 0.0845]`, `EYE_R`, l'iris, `RADIX = [0, 0.017, 0.0905]`, `HEAD_SCALE = 1.07`,
  le casque (`helmet`), la casquette (`cap`), les sangles, les trois montures (`glasses.ts`).
- Zones du maillot inchangées (ourlet `TORSO_HEM`, bande claire, filets, fermeture, poches, col, manches) ; logo
  de poitrine et nom dans le dos posés sur le tissu (`chest-logo-glb.test.ts`).
- Budgets : tête ≈ 12 000 triangles, corps ≈ 18 000 ; chaque `.glb` d'avatar à ±5 % de sa taille sur main
  (`avatar.glb` 518 248 o, `avatar-f.glb` 520 708 o, `garage*.glb` ~515 Ko, `runner*.glb` ~500 Ko) ; le budget de
  lancement (`tools/ci/bundle-budget.mjs`) ne bouge pas.
- Lissé sous la lumière : écart de normale ≤ 5° sur 90 % des triangles de la tête, ≤ 10° partout (critère existant).
- **Portes de Tom** : aucune tâche marquée « porte » n'est close sans un rendu avant/après publié et validé par Tom.
  Rendus : serveur `npx vite --port 5231 --strictPort` dans le worktree, `PORT=5231 node tools/preview/shoot.mjs
  <png> "<requête>" 900 900`. Tête nue : `shot=close&focus=head&yaw=0|40|90&dist=0.5&dy=0.02&up=0.02&crank=90&glasses=none&avatar=<essai>`.
  Modelé : `pale`, `shadows=0`. Distance de jeu : `shot=chase`, `shot=lineup`, `shot=runner`.
- Couches `src/` (`shared < domain < infra < app < ui, render`) ; rien dans `src/main.ts`.
- Entrée de nouveauté et PR vers `main` à la fin (tâche 10) ; pas d'e2e en local, la CI les joue sur les cinq profils.

## Review Focus

1. **Casque, casquette, lunettes traversés** par le nouveau crâne ou le nouveau nez : aucun sommet de peau ou de
   cheveux dans la matière du casque ni de la casquette (test tâche 4) ; `eyewear-glb.test.ts` passe (tâche 10).
2. **Buste qui se pince ou gonfle selon la pose** (assis penché contre debout) : le volume du tronc assis et debout
   reste à ±5 % (test tâche 7).
3. **Cou qui s'étire ou se tord** entre tête relevée (vélo) et tête droite (course) : pas de pli ni de rétrécissement
   de plus de 10 % de la section du cou entre les deux poses (test tâche 8), et images du coureur en mouvement.
4. **Couture ou marche** entre la cage et les membres, au raccord tête-cou, cou-col, épaule-bras : continuité de la
   distance de part et d'autre (tests tâches 4 et 7) et rendus `pale` de près.
5. **Portrait du coureur périmé** : l'image de repli `src/assets/rider-portrait.jpg` montre l'ancien visage tant
   qu'elle n'est pas refaite (tâche 10).

---

### Task 1 : cage et subdivision

**Files :**
- Create : `tools/assets/cage.ts`
- Test : `tools/assets/cage.test.ts`

**Interfaces :**
- Produces :
  - `type V3 = [number, number, number]`
  - `interface Cage { points: V3[]; faces: number[][] }` (faces en polygones, ordre trigonométrique vu de l'extérieur)
  - `gridCage(half: V3[][]): Cage` — `half[row][col]` : rangées du bas vers le haut, colonnes de l'avant (col 0,
    sur le plan x = 0) vers l'arrière (dernière colonne, sur x = 0) en passant par x > 0. Miroir en x, fermeture en
    cylindre, une face polygonale à chaque bout.
  - `subdivide(cage: Cage, levels: number): Cage` — Catmull-Clark (faces n-gones acceptées au premier niveau).
  - `triangles(cage: Cage): { positions: Float32Array; indices: Uint32Array }`

- [ ] **Step 1 : tests qui échouent** dans `cage.test.ts` :
  - `gridCage` d'une demi-grille 3 × 4 : surface fermée (chaque arête partagée par exactement deux faces), points du
    plan x = 0 non dupliqués.
  - `subdivide(cube, 3)` : tous les points à moins de 1 % d'un rayon moyen commun de la boîte (forme arrondie),
    aucun hors du cube d'origine ; nombre de faces = 6 × 4³.
  - Symétrie : pour une cage miroir, chaque point (x, y, z) a un jumeau (−x, y, z) à 1e-9 près après 3 niveaux.
  - `triangles` : surface fermée, normales sortantes (volume signé > 0).
- [ ] **Step 2 :** `npx vitest run tools/assets/cage.test.ts` → FAIL (module absent).
- [ ] **Step 3 :** implémenter `cage.ts` (Catmull-Clark classique : points de face, d'arête, repositionnement des sommets).
- [ ] **Step 4 :** relancer → PASS.
- [ ] **Step 5 :** commit `Cage lissée : grille miroir et subdivision de Catmull-Clark`.

### Task 2 : distance signée d'un maillage

**Files :**
- Create : `tools/assets/mesh-sdf.ts`
- Test : `tools/assets/mesh-sdf.test.ts`

**Interfaces :**
- Consumes : `triangles()` (tâche 1).
- Produces : `meshSdf(mesh: { positions: Float32Array; indices: Uint32Array }, lo: V3, hi: V3, h: number): (x: number, y: number, z: number) => number`
  — grille de distances exactes au pas `h`, signe par parité de rayons ou nombre d'enroulement, lecture trilinéaire ;
  hors de la grille, distance à la boîte plus la valeur du bord (positive).

- [ ] **Step 1 : tests qui échouent** :
  - Sphère (cube subdivisé 4 fois, puis projeté sur r = 0,05) : `sdf(0,0,0) ≈ -0.05` à 0,5 mm, `sdf(0.1,0,0) ≈ 0.05`
    à 0,5 mm, `|sdf| < 0.3 mm` sur 200 points de la surface.
  - Continuité : sur une droite traversant la surface, deux lectures à 0,1 mm d'écart diffèrent de moins de 0,15 mm.
  - Temps : grille 0,22 × 0,34 × 0,30 m au pas de 1 mm construite en moins de 30 s (`it(..., 60_000)`).
- [ ] **Step 2 :** lancer → FAIL.
- [ ] **Step 3 :** implémenter (seau spatial des triangles ; distance exacte point-triangle ; calcul seulement dans
  une bande de ±6 mm autour de la surface, ailleurs le signe et la distance au bord de la bande suffisent).
- [ ] **Step 4 :** lancer → PASS.
- [ ] **Step 5 :** commit `Distance signée d'un maillage, sur grille`.

### Task 3 : teinte de peau par sommet

**Files :**
- Modify : `tools/assets/mesh.ts` (`MeshBuilder`), `tools/assets/gltf.ts:30-50`, `src/render/core/region-material.ts`
- Test : `src/render/core/region-material.test.ts`, `tools/assets/mesh.test.ts`

**Interfaces :**
- Produces :
  - `MeshBuilder.tint: number[]` — deux valeurs par sommet : `[rougeur 0..1, vers la couleur des cheveux 0..1]` ;
    vide = aucune teinte.
  - Attribut glTF `_TINT` (VEC2), écrit seulement si `tint.length === 2 × sommets` ; lu `_tint` dans three.
  - Dans `RegionMaterial`, pour la zone `skin` seulement : `couleur = mix(base × mix(1, FLUSH, t.x), cheveux, t.y)`,
    `FLUSH = (1.0, 0.80, 0.78)` (valeur de départ, à régler sur les rendus) ; la teinte n'est lue que si la géométrie
    porte `_tint` (un modèle sans l'attribut s'affiche comme avant).
- [ ] **Step 1 : tests qui échouent** : `addMesh` accepte `tint` par sommet et `MeshBuilder.tint` a 2 valeurs par
  sommet ; le `.glb` écrit porte `_TINT` quand la teinte est donnée et ne le porte pas sinon ; `RegionMaterial` sur une
  géométrie sans `_tint` construit son nœud de couleur sans erreur.
- [ ] **Step 2 :** lancer `npx vitest run tools/assets/mesh.test.ts src/render/core/region-material.test.ts` → FAIL.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer → PASS ; `npx tsc --noEmit -p .` propre.
- [ ] **Step 5 :** commit `Peau : une teinte par sommet (rougeur, sourcils)`.

### Task 4 : tête de l'homme en cage — **porte**

**Files :**
- Create : `tools/assets/cages/head-m.ts` (demi-grille de la tête), `tools/assets/essai.ts` (modèle d'essai)
- Modify : `tools/assets/head.ts` (`faceBase`, `face`, `hair`, `cranium`, `skinSdf`), `tools/assets/figure.ts` (`FaceShape.cage?`)
- Test : `tools/assets/head.test.ts`, `tools/assets/head-landmarks.test.ts` (nouveau)

**Interfaces :**
- Consumes : `gridCage`, `subdivide`, `triangles` (tâche 1), `meshSdf` (tâche 2).
- Produces :
  - `FaceShape.cage?: V3[][]` — demi-grille dans le repère de la tête (mètres, taille réelle). Présente : la cage
    remplace crâne, masse du visage, mâchoire, menton, joues, pommettes, arcades, nez, lèvres. Absente : ancien chemin.
  - `headCageSdf(f: FaceShape): (x, y, z) => number` (mis en cache par visage), grille 1 mm sur
    `[-0.11,-0.19,-0.15]..[0.11,0.15,0.15]`.
  - `node --import ./tools/ts-resolve.mjs tools/assets/essai.ts <nom> [m|f] [bare]` → `tools/preview/essais/<nom>.glb`
    (via `buildAvatar(out, { figure, bare })`).

Structure de la cage (décision) : environ 18 rangées du bas du cou au sommet, plus serrées sur le visage (sous le
menton, menton, pli du menton, lèvre inférieure, fente, lèvre supérieure, base du nez, pointe, milieu du nez, yeux,
racine, sourcils, front, lisière, sommet) ; environ 14 colonnes de l'axe du visage à la nuque (axe, aile du nez,
coin interne de l'œil, milieu de l'œil, coin externe, pommette/tempe, côté, devant l'oreille, derrière l'oreille,
occiput…). Le haut du cou de la cage plonge dans le cou actuel (`neckShape`, inchangé jusqu'à la tâche 8). La cage
ne creuse pas les yeux : la coque des paupières reste `sphere(EYE_C, LID_R)` fondue puis `carve(eyeAperture)`,
`lidCrease`, narines et fente des lèvres restent des découpes, redessinées pour la nouvelle forme.

Repères visés, homme (repère de la tête, mètres ; sources : moyennes anthropométriques adultes) :

| Mesure | Cible |
|---|---|
| Glabelle, profil (y = 0,030) : z | 0,100 – 0,112 |
| Racine du nez (y = 0,017) : en retrait de la glabelle | ≥ 5 mm |
| Pointe du nez (y ≈ −0,027) : z | 0,118 – 0,126 |
| Nasion → bas du menton | 0,118 – 0,126 |
| Menton (pogonion) : retrait sous la lèvre inférieure | 0 – 6 mm |
| Demi-largeur aux pommettes (y ≈ 0) | 0,064 – 0,070 |
| Demi-largeur aux angles de la mâchoire (y ≈ −0,070) | 0,050 – 0,056 |
| Demi-largeur de la bouche (commissure) | 0,024 – 0,028 |
| Ouverture des paupières au centre de l'œil | 9 – 11,5 mm |
| Creux sous la pommette (x = 0,05, y = −0,035) | ≥ 2 mm sous la droite pommette-mâchoire |

- [ ] **Step 1 : rendus « avant »** de la tête nue (face, 40°, profil) et en `pale`, d'après main : `essai.ts avant-m m bare`.
- [ ] **Step 2 : tests qui échouent** dans `head-landmarks.test.ts`, un `it` par ligne du tableau, mesurés sur
  `headSdf(…, FIGURE.m.face)` (sonde le long de z comme `surfaceZ`, le long de x pour les largeurs) ; plus :
  - aucun sommet de la tête extraite (peau, cheveux) avec `helmet(p) < 0` ni `cap(p) < 0` ;
  - continuité tête-cou : sur 50 points de la jonction, la distance ne saute pas de plus de 0,3 mm entre lectures
    voisines à 0,5 mm.
- [ ] **Step 3 :** lancer `npx vitest run tools/assets/head-landmarks.test.ts` → FAIL.
- [ ] **Step 4 :** modeler `head-m.ts` d'après des photos de face et de profil (proportions, jamais une personne
  reconnaissable), brancher `FaceShape.cage` dans `head.ts` ; caractère visé : spec, § Caractère (homme).
- [ ] **Step 5 :** `npx vitest run tools/assets/head-landmarks.test.ts tools/assets/head.test.ts tools/assets/figure.test.ts`
  → PASS. Les tests de `head.test.ts` qui décrivent l'ancien modelé (lèvres, pli, relief du front) sont gardés s'ils
  restent vrais, réécrits en critères sur la nouvelle forme sinon ; le test de l'oreille « intacte » passe tel quel.
- [ ] **Step 6 : rendus « après »** mêmes vues ; page avant/après (artefact) avec les photos de référence à côté ;
  **Tom valide**. Chaque retour → retouche de la cage, tests, rendus.
- [ ] **Step 7 :** commit `Tête de l'homme modelée sur une cage lissée`.

### Task 5 : peau nuancée du visage — **porte**

**Files :**
- Modify : `tools/assets/head.ts` (`headRegion`, nouveau `skinTint`, `extract` qui remplit `tint`)
- Test : `tools/assets/head.test.ts`

**Interfaces :**
- Consumes : `MeshBuilder.tint` (tâche 3), cage de la tâche 4.
- Produces : `skinTint(x: number, y: number, z: number, f: FaceShape): [number, number]`.

- [ ] **Step 1 : tests qui échouent** : rougeur ≥ 0,8 au milieu des lèvres, 0,15 – 0,35 sur la pommette, ≤ 0,05 au
  front ; teinte cheveux ≥ 0,85 à la tête du sourcil, décroissante vers la queue (≤ 0,5 au dernier quart), et passant
  de 0,8 à 0,1 en 1,5 – 3 mm au bord (pas de bord franc) ; les sourcils ne sont plus une zone `REGION.hair` (seuls
  cheveux et fond des narines le restent).
- [ ] **Step 2 :** lancer → FAIL.
- [ ] **Step 3 :** implémenter ; le relief du sourcil (`browRelief`) reste, léger.
- [ ] **Step 4 :** lancer → PASS ; rendus de près (face, 40°) et à distance de jeu ; **Tom valide**.
- [ ] **Step 5 :** commit `Visage : lèvres et joues rosées, sourcils au bord adouci`.

### Task 6 : tête de la femme en cage — **porte**

**Files :**
- Create : `tools/assets/cages/head-f.ts`
- Modify : `tools/assets/figure.ts` (`FEMALE.face.cage`, réglages qui ne servent plus retirés), `tools/assets/head.ts` si besoin
- Test : `tools/assets/head-landmarks.test.ts`, `tools/assets/figure.test.ts`

Repères visés, femme : mêmes mesures que la tâche 4, avec pointe du nez 0,115 – 0,122 ; nasion → menton 0,110 – 0,118 ;
pommettes 0,061 – 0,067 ; angles de la mâchoire 0,045 – 0,051 ; bouche 0,023 – 0,027 ; menton 0 – 7 mm ; ouverture
des paupières 10 – 12 mm ; lèvres plus pleines (hauteur du rouge de la lèvre inférieure +15 % par rapport à
l'homme). Caractère : spec, § Caractère (femme). La queue de cheval et la ligne des cheveux restent ; la queue
naît toujours sous le casque et la casquette (test existant de `figure.test.ts`).

- [ ] **Step 1 :** rendus « avant » (`essai.ts avant-f f bare`).
- [ ] **Step 2 :** tests de repères en `describe.each` sur les deux visages → FAIL pour `f`.
- [ ] **Step 3 :** modeler `head-f.ts` (partir de la cage de l'homme, puis la féminiser : pas un triangle pointu).
- [ ] **Step 4 :** `npx vitest run tools/assets/head-landmarks.test.ts tools/assets/head.test.ts tools/assets/figure.test.ts` → PASS.
- [ ] **Step 5 :** rendus après, page avant/après (les deux visages côte à côte) ; **Tom valide**.
- [ ] **Step 6 :** commit `Tête de la femme modelée sur une cage lissée`.

### Task 7 : buste de l'homme en cage — **porte**

**Files :**
- Create : `tools/assets/cages/torso-m.ts`
- Modify : `tools/assets/sdf.ts` (`Tube.at`), `tools/assets/avatar.ts` (`body`, `trapezius`, `torsoTube`), `tools/assets/figure.ts` (`TorsoShape.cage?`)
- Test : `tools/assets/torso.test.ts` (nouveau), `tools/assets/figure.test.ts`, `tools/assets/chest-logo-glb.test.ts`

**Interfaces :**
- Consumes : tâches 1 et 2.
- Produces :
  - `Tube.at(s: number, side: number, front: number): Vector3` — point à l'abscisse `s` de l'axe, décalé dans le
    repère transporté (côté, avant).
  - `TorsoShape.cage?: V3[][]` — demi-grille en coordonnées du tronc `[côté, s, avant]` (mètres), du bas du bassin à
    la base du cou, épaules jusqu'à l'acromion (clavicules, trapèzes, omoplates, cage thoracique, pectoraux, taille).
  - `cageTorso(pose: Pose, shape: TorsoShape): Shape` — distance par la cage posée le long de `torsoTube(pose)` ;
    `regionAt` et `skinAt` repris du tube (`locate` → `region(s, θ)`, `chainSkin`). Remplace le tube et le trapèze
    dans `body()` quand `shape.cage` existe ; le deltoïde reste une forme à part.

- [ ] **Step 1 : mesurer avant de corriger** : rendus `pale` du buste sur main (assis 30°/90°, debout de face et de
  dos) avec la grille d'extraction du corps à 5 mm puis 3 mm (réglage temporaire) ; noter dans le commit ce qui
  fait onduler la surface. Si c'est la grille, le tronc est extrait plus fin (sous-boîte ou pas global), triangles
  du corps toujours ≈ 18 000.
- [ ] **Step 2 : tests qui échouent** dans `torso.test.ts` :
  - volume du tronc (cage posée) assis et debout à ±5 % ;
  - demi-largeur aux épaules (acromion) égale à `DEFAULT_BODY.shoulderHalfWidth` ± 8 mm ; pente du trapèze, du cou à
    l'acromion, entre 15° et 25° sous l'horizontale (debout) ;
  - continuité tronc-bassin, tronc-bras, tronc-cou : pas de saut de plus de 0,3 mm entre lectures voisines à 0,5 mm ;
  - zones : ourlet, bande claire, fermeture et poches aux mêmes `s` qu'avant (comparer `region` sur 500 points de la
    surface, ≥ 98 % identiques).
- [ ] **Step 3 :** lancer `npx vitest run tools/assets/torso.test.ts` → FAIL.
- [ ] **Step 4 :** modeler `torso-m.ts` ; brancher.
- [ ] **Step 5 :** `npx vitest run tools/assets/torso.test.ts tools/assets/figure.test.ts tools/assets/chest-logo-glb.test.ts` → PASS
  (régénérer `npm run assets -- avatar runner garage` avant le dernier).
- [ ] **Step 6 :** rendus `pale` et en maillot, assis, debout, en course (profil et dos, en mouvement) ; **Tom valide**.
- [ ] **Step 7 :** commit `Buste de l'homme modelé sur une cage lissée`.

### Task 8 : cou entre deux repères, deltoïde redessiné — **porte**

**Files :**
- Create : `tools/assets/cages/neck.ts` (anneaux du cou, par personnage)
- Modify : `tools/assets/avatar.ts` (`neckTube`, `collarRim`, `deltoid`, fusions de `body`), `tools/assets/head.ts` (`buildHead` : `neckShape`), `tools/assets/figure.ts`
- Test : `tools/assets/torso.test.ts`

**Interfaces :**
- Produces : `neckShape(pose: Pose, shape: TorsoShape): Shape` — anneaux du bas dans le repère du tronc, du haut
  dans le repère de la tête (`headFrame`), mélange progressif (lissé) entre les deux ; utilisé par le corps (partie
  sous le col, zone maillot) et par la tête (partie au-dessus, zone peau). Poids : du `neck` vers `head` comme aujourd'hui.

- [ ] **Step 1 : tests qui échouent** : section du cou à mi-hauteur assis et debout à ±10 % ; aucun anneau qui se
  croise (aire signée de chaque anneau > 0) ; pomme d'Adam présente chez l'homme seulement ; le bord du col
  (`collarRim`) reste sur le cou (distance au cou ≤ 1 mm) ; deltoïde : continuité épaule-bras (0,3 mm).
- [ ] **Step 2 :** lancer → FAIL.
- [ ] **Step 3 :** implémenter (sterno-cléido-mastoïdiens, nuque, trapèzes ; deltoïde aux nouvelles cotes, fusion revue).
- [ ] **Step 4 :** lancer → PASS ; rendus du coureur en mouvement (profil, dos) et du cycliste tête relevée ; **Tom valide**.
- [ ] **Step 5 :** commit `Cou modelé entre la tête et le tronc, épaules redessinées`.

### Task 9 : buste de la femme en cage — **porte**

**Files :**
- Create : `tools/assets/cages/torso-f.ts`
- Modify : `tools/assets/figure.ts` (`FEMALE.torso.cage`, bosses `chest` retirées)
- Test : `tools/assets/torso.test.ts`, `tools/assets/figure.test.ts`

Forme : une seule masse de poitrine sous un maillot de sport (pas deux bosses), dessous doux qui rejoint la cage
thoracique sans arête ; taille marquée sans étranglement ; épaules plus étroites et plus tombantes ; bassin inchangé
(raccord des jambes). Les tests existants de `figure.test.ts` (épaules plus étroites, taille marquée, poitrine,
bassin gardé, cou plus fin) restent vrais.

- [ ] **Step 1 : tests qui échouent** (`describe.each` sur m et f dans `torso.test.ts`) ; en plus pour `f` : sous la
  poitrine, la courbure de la surface sur le profil ne dépasse pas 1/8 mm⁻¹ (pas d'arête), et aucune normale du
  maillage extrait n'y diffère de plus de 25° de ses voisines.
- [ ] **Step 2 :** lancer → FAIL pour `f`.
- [ ] **Step 3 :** modeler `torso-f.ts` ; brancher.
- [ ] **Step 4 :** `npx vitest run tools/assets/torso.test.ts tools/assets/figure.test.ts` → PASS ; rendus `pale` et en
  maillot, assise, debout, en course ; **Tom valide**.
- [ ] **Step 5 :** commit `Buste de la femme modelé sur une cage lissée`.

### Task 10 : intégration, nouveauté, PR

**Files :**
- Modify : `src/assets/*.glb` (régénérés), `src/assets/rider-portrait.jpg`, `tools/assets/figure.ts` (anciens réglages
  de visage et de buste devenus inutiles retirés), `tools/assets/head.ts` (ancien chemin sans cage retiré)
- Create : `src/domain/whatsnew/catalog/2026-12-17-visages-et-silhouettes.ts`

- [ ] **Step 1 :** `npm run assets -- avatar runner garage avatar-f runner-f garage-f` ; noter tailles et triangles
  (budgets des contraintes globales).
- [ ] **Step 2 :** `npx vitest run tools/assets src/render` → PASS (dont `eyewear-glb`, `chest-logo-glb`, `bike-glb`).
- [ ] **Step 3 :** portrait de repli : serveur sur 5199, `node tools/assets/rider-portrait-fallback.cjs`.
- [ ] **Step 4 :** planche finale : les deux personnages, assis, debout (garage), en course (profil, dos, en
  mouvement), de près et à distance de jeu ; **Tom valide** l'ensemble.
- [ ] **Step 5 :** entrée de nouveauté (copier un fichier voisin) : `kind: 'improved'`, titre court (« Des visages
  plus vrais »), texte du point de vue du cycliste (ton personnage a un vrai visage et une vraie carrure, de près au
  vestiaire comme en roulant), `icon` ; `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` → PASS.
- [ ] **Step 6 :** `npm run build` et `npx tsc --noEmit -p .` propres ; budget de lancement inchangé.
- [ ] **Step 7 :** commit, push, PR vers `main` (sans fusion automatique) ; corps : ce qui change, rendus, budgets,
  « vérifié sur desktop, mac, pixel9, iphone13, ipad » d'après la CI, ce qui reste à voir sur appareil réel.
