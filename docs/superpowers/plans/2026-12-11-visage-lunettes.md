# Visage et quatre modèles de lunettes — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** quatre modèles de lunettes au vestiaire (grand écran, demi-cerclée, rondes, sans lunettes), fabriqués par un seul générateur aux cotes réelles, et un visage plus fin (lèvres, sourcils, ombres, yeux), oreille inchangée.

**Architecture :** le vestiaire gagne l'emplacement `glasses` ; une pièce peut porter une forme (`Paints.glasses`). Les trois paires sont dans chaque modèle `.glb`, sur des zones de couleur à elles ; `RegionMaterial` replie sur un point les sommets des zones non portées (un appel de dessin, changement instantané, même chemin que `paint`). Les lunettes sortent de `head.ts` dans `tools/assets/glasses.ts` : contour du verre à plat → coque courbée → monture le long du bord → branches.

**Tech Stack :** TypeScript, three.js WebGPU (TSL), générateur `tools/assets` (surfaces implicites, balayages, meshopt), Vitest, Playwright (CI).

**Spec :** [docs/superpowers/specs/2026-12-11-visage-lunettes-design.md](../specs/2026-12-11-visage-lunettes-design.md)

## Global Constraints

- Couches : `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts`. Le domaine n'importe pas `render`.
- **L'oreille (`ear()` dans `head.ts`, `EAR_C`, `EAR_FLARE`) ne change pas.** Le casque et la casquette non plus.
- Les trois paires ensemble : **≤ 6 000 triangles** par personnage.
- Le catalogue des pièces reste hors du lancement ; `node tools/ci/bundle-budget.mjs` après `npm run build` doit passer (165 Kio).
- Le vestiaire tient sur un écran d'iPhone 13 (844 × 390), sans défilement.
- Ids de pièces stables pour toujours : `sans-lunettes`, `lunettes-demi-cerclees`, `lunettes-rondes`.
- Tests unitaires depuis PowerShell : `npx vitest run <chemin>`. Nouveautés : `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false`.
- Fichiers à accents : éditer avec Edit, jamais `Get-Content`/`Set-Content`.
- E2e : pas en local ; la PR vers main les joue sur les cinq profils en CI.
- Après tout changement de `tools/assets` : `npm run assets` régénère `avatar.glb`, `runner.glb`, `garage.glb` (et les autres, sans changement attendu).

## Review Focus

1. **Lunettes non portées qui projettent une ombre ou restent visibles** (soleil rasant dans le garage, portrait) : rien ne doit apparaître. Test : rendu `glasses=none` avec ombres (tâche 2, étape 6).
2. **Coureur à pied avec casquette** : la visière ne doit traverser aucun modèle de lunettes, et les branches passent sous la casquette. Test : rendu `shot=runner` pour chaque modèle (tâche 4, étape 6).
3. **Tenue enregistrée avant ce changement** (sans emplacement `glasses`) : garde le grand écran, rien ne casse à la synchro. Test : `paintsOf({})` ne contient pas `glasses` et `shownOf({})` montre le grand écran (tâches 1 et 2).
4. **Tenue reçue d'un appareil plus récent** avec un id de lunettes inconnu : ignoré, grand écran. Test : `paintsOf({ glasses: 'lunettes-inconnues' })` sans `glasses` (tâche 1).
5. **Garage en tenue de course** (`runOutfit`) : le choix de lunettes du sport affiché suit. Test : `kitsOf` avec `runOutfit.glasses = 'sans-lunettes'` donne `run.glasses === 'none'` et `bike.glasses` absent (tâche 1).

---

### Task 1 : Vestiaire — emplacement « Lunettes » et ses trois pièces

**Files :**
- Create : `src/domain/progress/wardrobe/glasses.ts`
- Modify : `src/domain/progress/wardrobe/pieces.ts`
- Test : `src/domain/progress/wardrobe/wardrobe.test.ts`

**Interfaces :**
- Produces : `GLASSES = ['shield', 'half', 'round', 'none'] as const`, `type Glasses` (dans `glasses.ts`) ; `Slot` inclut `'glasses'` ; `Paints` = zones + `glasses?: Glasses` ; `Piece.paint: Paints`.

- [ ] **Étape 1 : tests qui échouent** dans `wardrobe.test.ts` :

```ts
describe('lunettes', () => {
  it('emplacement juste avant les verres, au vélo et en course', () => {
    expect(SLOTS.indexOf('glasses')).toBe(SLOTS.indexOf('lens') - 1);
    expect(slotsOf('run')).toContain('glasses');
  });
  it('« Sans lunettes » donnée à tous', () => {
    expect(ownedPieces(EMPTY_WARDROBE, []).map((p) => p.id)).toContain('sans-lunettes');
  });
  it('la forme passe dans les couleurs de la tenue', () => {
    expect(paintsOf({ glasses: 'sans-lunettes' }).glasses).toBe('none');
    expect(paintsOf({ glasses: 'lunettes-demi-cerclees' }).glasses).toBe('half');
    expect(paintsOf({ glasses: 'lunettes-rondes' }).glasses).toBe('round');
  });
  it('sans choix ou id inconnu : pas de forme (grand écran d’origine)', () => {
    expect(paintsOf({}).glasses).toBeUndefined();
    expect(paintsOf({ glasses: 'lunettes-inconnues' }).glasses).toBeUndefined();
  });
  it('demi-cerclée proposée aux niveaux, rondes aux niveaux multiples de cinq', () => {
    expect(pieceById('lunettes-demi-cerclees')?.from).toBe('level');
    expect(pieceById('lunettes-rondes')?.from).toBe('milestone');
  });
  it('chaque sport porte ses lunettes', () => {
    const k = kitsOf({ choices: {}, outfit: {}, runOutfit: { glasses: 'sans-lunettes' } });
    expect(k.run.glasses).toBe('none');
    expect(k.bike.glasses).toBeUndefined();
  });
});
```

- [ ] **Étape 2 :** `npx vitest run src/domain/progress/wardrobe` → échec (`glasses` inconnu).
- [ ] **Étape 3 : code.**
  - `glasses.ts` : `GLASSES`, `Glasses`, et `GLASSES_NAME: Record<Glasses, string>` = Grand écran, Demi-cerclées, Rondes, Sans lunettes.
  - `pieces.ts` :
    - `SLOTS` avec `'glasses'` avant `'lens'`, et `RUN_SLOTS` aussi ;
    - `NAMES.glasses = 'Lunettes'` ;
    - `ZONE.glasses = 'lens'` : jamais utilisé par `piece()`, mais le `Record` doit être complet ;
    - `Paints` étendu de `glasses?: Glasses` ;
    - `special` accepte `from: 'level'` ;
    - pièces `special('base', 'sans-lunettes', 'glasses', 'Sans lunettes', { glasses: 'none' })`, `special('level', 'lunettes-demi-cerclees', 'glasses', 'Lunettes demi-cerclées', { glasses: 'half' })` (insérée en 10ᵉ position des pièces de niveau, après `jersey-azur`) et `special('milestone', 'lunettes-rondes', 'glasses', 'Lunettes rondes', { glasses: 'round' })` (insérée après `lens-miroir-bleu`).
  - `paintsOf` n'a pas à changer : il fusionne déjà `piece.paint`.
- [ ] **Étape 4 :** `npx vitest run src/domain/progress` → tout passe. Corriger les tests existants qui comptent les emplacements (11 → 12) ou figent l'ordre des pièces de niveau.
- [ ] **Étape 5 : commit** « Vestiaire : emplacement Lunettes et trois modèles ».

### Task 2 : Matière — zones des trois paires et masquage des paires non portées

**Files :**
- Modify : `src/render/core/asset-contract.ts`, `src/render/core/region-material.ts`, `tools/preview/preview.ts`
- Test : `src/render/core/region-material.test.ts` (créer s'il n'existe pas)

**Interfaces :**
- Consumes : `Glasses` (tâche 1).
- Produces :
  - `REGION.lensHalf = 31`, `eyewearHalf = 32`, `lensRound = 33`, `eyewearRound = 34`, `REGION_COUNT = 35` ;
  - `GLASSES_REGIONS: Record<Exclude<Glasses, 'none'>, { lens: RegionName; frame: RegionName }>` (shield → `lens`/`eyewear`) ;
  - `type Kit = Partial<Record<RegionName, Partial<Finish>>> & { glasses?: Glasses }` ;
  - `shownOf(kit: Kit): number[]` (1 ou 0 par zone).

- [ ] **Étape 1 : tests qui échouent :**

```ts
it('les verres des trois paires prennent la couleur choisie', () => {
  const f = finishesOf({ lens: { color: 0x4fa8ff } });
  for (const r of ['lens', 'lensHalf', 'lensRound'] as const) expect(f[REGION[r]]!.color).toBe(0x4fa8ff);
});
it('seule la paire portée est montrée, le grand écran par défaut', () => {
  const on = (kit: Kit, r: RegionName) => shownOf(kit)[REGION[r]];
  expect(on({}, 'lens')).toBe(1);
  expect(on({}, 'lensHalf')).toBe(0);
  expect(on({ glasses: 'round' }, 'eyewearRound')).toBe(1);
  expect(on({ glasses: 'round' }, 'eyewear')).toBe(0);
  expect(on({ glasses: 'none' }, 'lens') + on({ glasses: 'none' }, 'lensHalf') + on({ glasses: 'none' }, 'lensRound')).toBe(0);
  expect(on({ glasses: 'none' }, 'skin')).toBe(1);
});
```

- [ ] **Étape 2 :** `npx vitest run src/render/core` → échec.
- [ ] **Étape 3 : code.**
  - Finitions par défaut : `lensHalf`/`lensRound` = celle de `lens` ; `eyewearHalf` = `eyewear` ; `eyewearRound` = métal doré `f(0xd4b26a, 0.25, 0.9)`.
  - `finishesOf` : `lensHalf` et `lensRound` prennent `kit.lens` ; `eyewearHalf` prend `kit.eyewear`.
  - `RegionMaterial` :
    - un `uniformArray` de flottants « montré » ;
    - `positionNode = positionLocal.mul(shown.element(region))`, qui replie sur l'origine locale les sommets d'une zone cachée ;
    - `paint` met à jour ce tableau ;
    - reflet du verre : sur les trois zones de verre seulement, ajouter à `emissiveNode` un terme de Fresnel teinté par `rimColor` et par la couleur du verre, du même esprit que le liseré. Réglage jugé sur les rendus de la tâche 3.
  - Vérifier dans three que `positionNode` s'applique avant le squelette et aussi à la passe d'ombre. Sinon, utiliser le nœud prévu pour l'ombre.
- [ ] **Étape 4 :** `npx vitest run src/render/core` → passe.
- [ ] **Étape 5 :** paramètre `glasses=shield|half|round|none` dans `tools/preview/preview.ts`, ajouté au kit de `place()` et du coureur.
- [ ] **Étape 6 : vérification au rendu**, avec le serveur de dev et les modèles actuels, dont seul le grand écran existe :
  - `node tools/preview/shoot.mjs <out>.png "shot=close&focus=head&yaw=40&dist=0.5&dy=0.02&up=0.02&crank=90&glasses=none"` : plus de lunettes, et aucune ombre de lunettes sur le visage ;
  - `glasses=shield` : identique à avant.
- [ ] **Étape 7 : commit** « Matière : zones des trois paires de lunettes, paires non portées masquées ».

### Task 3 : Générateur de lunettes et grand écran refait

**Files :**
- Create : `tools/assets/glasses.ts`, `tools/assets/glasses.test.ts`
- Modify : `tools/assets/head.ts` (retirer `glasses()`, exporter `face`, `toWorld`, `EAR_C`, `type Frame` ; `buildHead` appelle `buildGlasses` pour chaque modèle)

**Interfaces :**
- Consumes : `REGION`, `GLASSES_REGIONS` (tâche 2) ; `headFrame`, `face`, `toWorld` de `head.ts`.
- Produces :
  - `interface GlassesSpec { outline(u: number): [x: number, y: number]; mirrored: boolean; baseCurve: number; rim: 'top' | 'full'; rimSection: [w: number, h: number] }`, plus les champs du pont et des branches, au choix du constructeur ;
  - `GLASSES_SPECS: Record<Exclude<Glasses, 'none'>, GlassesSpec>` ;
  - `buildGlasses(b: MeshBuilder, F: Frame, faceSdf, headBone: number, model): { tris: number; lensEdge: Vector3[]; templeEnds: Vector3[] }`.

Principe : le contour du verre est dessiné en coordonnées de face (x vers la gauche, y vers le haut, en mètres, centré au milieu du nez). Il est projeté sur une coque dont la courbure est celle d'un verre de sport : base 8, rayon ≈ 66 mm sur la largeur, plus une légère courbure verticale. La coque est reculée jusqu'à garder le jour minimal avec le visage (même recherche que l'actuelle `fits`). Le verre fait 2 mm d'épaisseur, avec une tranche visible. La monture est un balayage le long du bord exact du verre : en haut seulement (`top`) ou tout autour (`full`). Les branches partent de la monture, passent sous le bord du casque et finissent posées sur le haut de l'oreille (`EAR_C` + 2,7 cm en y), puis derrière.

Cotes du grand écran (d'après les écrans de sport du marché) :
- largeur totale 132 mm ;
- hauteur 52 mm au milieu de chaque œil, 30 mm aux tempes ;
- échancrure du nez de 24 mm de large et 16 mm de haut ;
- monture du haut de 3 × 2,5 mm ;
- branches de 4 mm de haut et 2 mm d'épaisseur.

- [ ] **Étape 1 : tests qui échouent** (`glasses.test.ts`, sur la pose de pédalage, comme `hand.test.ts`) :
  - `jour avec la peau` : chaque sommet de verre est à ≥ 3 mm du visage (`face` > 0,003), sauf à moins de 12 mm de l'axe du nez (≥ 1 mm) ;
  - `rien ne traverse la peau` : chaque sommet de monture et de branche a `face` ≥ 0,0005 ;
  - `monture collée au verre` : chaque point du haut de `lensEdge` est à ≤ 1,5 mm d'un sommet de monture ;
  - `branches sur l'oreille` : chaque `templeEnds[i]` est à ≤ 12 mm du point (± `EAR_C[0]`, `EAR_C[1]` + 0,027, `EAR_C[2]`) en repère tête ;
  - `cotes du grand écran` : l'étendue en x des sommets de verre est entre 0,125 et 0,14 m (avant `HEAD_SCALE`) ;
  - `zones` : seulement `REGION.lens` et `REGION.eyewear`.
- [ ] **Étape 2 :** `npx vitest run tools/assets/glasses.test.ts` → échec.
- [ ] **Étape 3 :** écrire `glasses.ts` et `GLASSES_SPECS.shield` ; `buildHead` construit le grand écran à la place de l'ancien `glasses()`.
- [ ] **Étape 4 :** tests de la tâche → passent ; `npx vitest run tools/assets` → rien d'autre ne casse.
- [ ] **Étape 5 :** `npm run assets -- avatar runner garage` ; noter triangles et poids des trois `.glb`.
- [ ] **Étape 6 : rendus avant/après.**
  - Vues : face, 40°, 90° ; coureur `shot=runner&still=1&focus=head&dist=0.5` ; garage.
  - Tout est publié sur une page claude.ai « Visage et lunettes : avant / après », sur le modèle de la page des mains : rendus de départ du 11/12 à gauche, nouveaux à droite.
  - **Tom juge ; on ne passe pas aux autres modèles sans son accord.**
- [ ] **Étape 7 : commit** « Lunettes : un générateur aux cotes réelles, grand écran refait ».

### Task 4 : Demi-cerclée et rondes

**Files :**
- Modify : `tools/assets/glasses.ts`, `tools/assets/glasses.test.ts`, `tools/assets/head.ts`

**Interfaces :**
- Consumes : `GlassesSpec`, `buildGlasses` (tâche 3).

Cotes :
- **demi-cerclée** : deux verres de 58 × 40 mm, pont de 16 mm, monture du haut seulement, branches comme le grand écran ;
- **rondes** : verres ronds de 46 mm de diamètre, cercle complet de 1,6 mm en métal, pont en arc de 18 mm avec plaquettes, branches fines de 1,6 mm ;
- les deux en courbure faible (base 4).

- [ ] **Étape 1 : tests qui échouent** : les tests de la tâche 3 en `describe.each` sur les trois modèles, avec pour chacun :
  - ses cotes (demi-cerclée : chaque verre entre 0,055 et 0,062 m de large ; rondes : diamètre entre 0,042 et 0,048 m) ;
  - ses zones (`GLASSES_REGIONS`).
  Et `les trois paires ≤ 6 000 triangles`.
- [ ] **Étape 2 :** échec.
- [ ] **Étape 3 :** `GLASSES_SPECS.half` et `.round` ; `buildHead` construit les trois paires (casque et casquette).
- [ ] **Étape 4 :** `npx vitest run tools/assets` → passe.
- [ ] **Étape 5 :** `npm run assets -- avatar runner garage`.
- [ ] **Étape 6 : rendus** de chaque modèle (`glasses=half`, `glasses=round`), en face, à 40°, à 90° et en coureur. Vérifier que la visière de la casquette ne traverse rien. Ajouter les rendus à la page ; **Tom juge**.
- [ ] **Étape 7 : commit** « Lunettes : demi-cerclées et rondes ».

### Task 5 : Visage — lèvres, sourcils, ombres, yeux

**Files :**
- Modify : `tools/assets/head.ts` (`lips`, `relief`, `brow`/`headRegion`, paupières et `eyeRegion`, paramètres d'`extract` de la tête) ; ne pas toucher à `ear`.
- Test : `tools/assets/head.test.ts` (créer)

- [ ] **Étape 1 : mesurer avant de corriger.** D'où viennent les taches autour de la bouche : simplification (`simplify`, 12 000 triangles, erreur 0,0004) ou normales ? Script jetable `lab/face-probe.ts`, non commité, comme `wrist-probe.ts` : il relève les normales et l'écart à la surface implicite autour de la bouche. On corrige la cause mesurée.
- [ ] **Étape 2 : tests qui échouent** (`head.test.ts`) :
  - `oreille intacte` : `ear()` donne les mêmes valeurs qu'avant sur une grille de 200 points autour de `EAR_C`. Valeurs relevées sur main avant toute modification et figées dans le test ;
  - `lèvres lisibles` : le long de x = 0, profondeur du sillon entre les lèvres ≥ 1 mm, et lèvre inférieure en avant de la lèvre supérieure de 0 à 3 mm ;
  - `sourcils en relief` : `face` au centre du sourcil est 0,4 à 1 mm plus haute qu'à 6 mm au-dessus, sur la même verticale.
- [ ] **Étape 3 :** corriger dans cet ordre :
  - lèvres (volumes, sillon, coins) ;
  - sourcils (léger relief qui suit la zone `hair` existante) ;
  - taches (la cause mesurée) ;
  - yeux : pli de paupière supérieure, coin intérieur (caroncule), iris un peu plus grand (rayon angulaire 0,5 au lieu de 0,45).
- [ ] **Étape 4 :** `npx vitest run tools/assets` → passe.
- [ ] **Étape 5 :** `npm run assets -- avatar runner garage` ; rendus `glasses=none` de face, à 40°, à 90°, plus le portrait ; publiés sur la page. **Tom juge.**
- [ ] **Étape 6 : commit** « Visage : lèvres, sourcils, yeux, sans taches autour de la bouche ».

### Task 6 : Vestiaire à l'écran, nouveauté, vérifications et PR

**Files :**
- Modify : `src/ui/progress/closet-model.ts`, `src/ui/progress/piece-art.ts`, `src/ui/progress/climb-rider.ts`, `tools/e2e/scenarios/progress.cjs`
- Create : `src/domain/whatsnew/catalog/2026-12-11-choisis-tes-lunettes.ts`
- Test : `src/ui/progress/closet-model.test.ts`, `src/ui/progress/piece-art.test.ts`

- [ ] **Étape 1 : tests qui échouent :**
  - `slotLabel('glasses', 'bike') === 'Lunettes'` ;
  - `originLabel('glasses') === 'Grand écran'` ;
  - `pieceArt` de chaque pièce de lunettes donne un dessin propre à son modèle : trois SVG différents, et celui de « Sans lunettes » montre un écran barré ;
  - `riderSvg` n'a pas de verre quand `paints.glasses === 'none'`.
- [ ] **Étape 2 :** échec → code : libellés, `SHAPE` des lunettes selon `piece.paint.glasses`, `pieceColour` neutre (crème) pour les lunettes. Puis les tests passent.
- [ ] **Étape 3 : e2e `progress.cjs`.**
  - Compte d'emplacements : 11 → 12.
  - Nouvelle étape : ouvrir l'emplacement Lunettes. On y attend 2 pièces (« Sans lunettes » et l'origine) et l'origine nommée « Grand écran ».
  - Porter `sans-lunettes`, vérifier `worn`, revenir à l'origine. `outside: ''` sur chaque étape : rien ne dépasse de l'écran.
- [ ] **Étape 4 : nouveauté.**
  - `kind: 'new'`, `title: 'Choisis tes lunettes'`, `icon: 'people'`, `featured: true`, cible le vestiaire si `target` le permet.
  - Texte proposé : « Au vestiaire, porte un grand écran, des demi-cerclées, des rondes ou rien du tout, avec la couleur de verre de ton choix ; et ton visage gagne en finesse. »
  - Vérifier : `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false`.
- [ ] **Étape 5 : vérifications.**
  - `npx tsc --noEmit` ; `npx eslint src tools` ; `npx vitest run`.
  - `npm run build` puis `node tools/ci/bundle-budget.mjs` : sous 165 Kio.
- [ ] **Étape 6 : performance.** Triangles du personnage avant et après (`info` de la page d'aperçu, `shot=lineup`) : écart ≤ 6 000 par personnage, noté dans la PR.
- [ ] **Étape 7 : commit, push, PR vers main** (jamais une autre branche). Dans la description :
  - les rendus ;
  - « entrée de nouveauté ajoutée : Choisis tes lunettes » ;
  - les profils e2e joués par la CI ;
  - ce qui reste à voir sur appareil : reflets du verre sur iPhone réel.
