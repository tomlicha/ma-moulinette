# Une tenue pour la course à pied : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Choisir « Course à pied » dans le garage habille le personnage de sa tenue de course (garage, route, portrait, miroir du vestiaire), séparée de la tenue du vélo, avec les mêmes pièces.

**Architecture:** `Wardrobe` gagne `runOutfit` ; le domaine sait quels emplacements existent par sport et dans quelle tenue une pièce se porte. La route et le garage reçoivent **les deux tenues** (cycliste peint avec celle du vélo, coureur avec celle de la course) : seul le portrait et le miroir dépendent du sport. Le garage garde deux personnages (cycliste, coureur à pied) dont un seul est visible.

**Tech Stack:** TypeScript, three/webgpu (`RegionMaterial`), Vitest, scénarios Playwright (`tools/e2e`).

**Spec:** `docs/superpowers/specs/2026-12-11-tenue-course-design.md`

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` (ESLint). **Rien dans `src/main.ts`** ; le branchement va dans `src/composition/` (ordre des modules : `composition/index.ts`, voir `docs/architecture.md`).
- Budget du lancement : 165 Kio (`npm run budget`). Catalogue des pièces et `runner.glb` restent chargés à la demande.
- Mode course : six emplacements, `jersey, shorts, helmet, lens, shoe, sock` ; « casque » s'affiche « Casquette ». Mains nues (pas de gants).
- Une pièce prise ou portée va dans la tenue du sport en cours si l'emplacement y existe, sinon dans celle du vélo.
- Une tenue de course vide = couleurs d'origine du coureur. L'ancien format gardé (sans `runOutfit`) reste lisible ; `outfit` = tenue du vélo.
- Pas d'e2e en local : la CI les joue après la PR vers `main`. Localement : `npm run typecheck`, `npm run lint`, `npx vitest run <dossier>` (depuis PowerShell).
- Cinq profils au compte rendu : desktop, mac, pixel9, iphone13, ipad.

## Review Focus

- Vestiaire d'un autre appareil sans `runOutfit` fusionné avec un local qui en a un : la tenue de course locale ne disparaît pas.
- Un défi donne une pièce « cadre » pendant qu'on est en mode course, et « Le porter » : elle va dans la tenue du vélo, pas dans le vide.
- Passer en course avant que `runner.glb` soit chargé (réseau lent) : le cycliste reste visible, pas de personnage invisible ; au chargement, le coureur est déjà habillé.
- Changer de sport pendant que le portrait se refait : le plus récent gagne (pas d'image du mauvais sport).
- Un compte qui n'a jamais ouvert le vestiaire (pas de clé gardée) : rien n'est repeint, le coureur garde ses couleurs d'origine.

---

### Task 1: Le domaine, des tenues par sport

**Files:**
- Modify: `src/domain/progress/wardrobe/pieces.ts`, `saved.ts`, `wardrobe.ts`
- Test: `src/domain/progress/wardrobe/wardrobe.test.ts` (étendre), `saved.test.ts` (créer si absent, sinon étendre)
- Modify (appelants, tenue du vélo en attendant la tâche 5) : `src/composition/progress-kit.ts` (`take`, `wear`, discovery)

**Interfaces:**
- Produces, dans `pieces.ts` : `type WardrobeSport = 'bike' | 'run'` ; `const RUN_SLOTS: readonly Slot[]` (`jersey, shorts, helmet, lens, shoe, sock`, dans l'ordre de `SLOTS`) ; `slotsOf(sport: WardrobeSport): readonly Slot[]` ; `sportFor(slot: Slot, sport: WardrobeSport): WardrobeSport` (`sport` si l'emplacement y existe, sinon `'bike'`).
- Produces, dans `saved.ts` : `Wardrobe = { choices; outfit; runOutfit?: Record<string, string | undefined> }`.
- Produces, dans `wardrobe.ts` : `outfitOf(w: Wardrobe, sport: WardrobeSport): Wardrobe['outfit']` ; `choose(w, level, currentLevel, pieceId, sport: WardrobeSport): Wardrobe` ; `wear(w, rewards, slot, pieceId, sport: WardrobeSport): Wardrobe`. `paintsOf(outfit)` ne change pas.

- [ ] **Step 1: Tests qui échouent** (`wardrobe.test.ts`), avec les valeurs de la spec :
  - `slotsOf('run')` vaut exactement `['jersey','shorts','helmet','lens','shoe','sock']` ; `slotsOf('bike')` vaut `SLOTS`.
  - `wear(w, [], 'jersey', 'jersey-corail', 'run')` (pièce possédée) écrit dans `runOutfit.jersey` et laisse `outfit` intact ; avec `'bike'`, l'inverse.
  - `wear(w, [], 'frame', id, 'run')` (pièce de cadre possédée) écrit dans `outfit.frame` (tenue du vélo).
  - `wear(..., undefined, 'run')` retire l'emplacement de `runOutfit` seulement.
  - `choose(w, 2, 2, id, 'run')` pour une pièce de maillot : `runOutfit.jersey === id`, `outfit.jersey` indéfini ; pour une pièce de cadre : dans `outfit`.
  - `outfitOf({ choices: {}, outfit: {} }, 'run')` vaut `{}` (sans `runOutfit`).
- [ ] **Step 2: Tests qui échouent** (`saved`) : `checkWardrobe` accepte un vestiaire sans `runOutfit` (résultat sans clé `runOutfit`), accepte un avec, refuse un `runOutfit` qui n'est pas un objet ou dont un id est mal formé ; `mergeWardrobes(winner, other)` prend le `runOutfit` du gagnant, sinon celui de `other`, jamais de clé `runOutfit: undefined` dans le résultat.
- [ ] **Step 3: Lancer** `npx vitest run src/domain/progress/wardrobe` : les nouveaux tests échouent.
- [ ] **Step 4: Implémenter** les signatures ci-dessus. `checkWardrobe` valide `runOutfit` comme `outfit` et le plafond `MAX_SLOTS` ; `save` du `WardrobeKeeper` compare en JSON, donc ne jamais écrire `runOutfit` vide.
- [ ] **Step 5: Passer `'bike'`** aux trois appels de `progress-kit.ts` pour que `npm run typecheck` passe.
- [ ] **Step 6: Lancer** `npx vitest run src/domain/progress src/app/wardrobe-keeper.test.ts`, puis `npm run typecheck` : verts.
- [ ] **Step 7: Corriger la spec** (phrase sur `choose` : « dans la tenue du sport en cours si l'emplacement y existe, sinon dans celle du vélo ») et commit :

```bash
git add -A && git commit -m "Vestiaire : une tenue de course à part, mêmes pièces" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 2: Le coureur de la route est habillé

**Files:**
- Modify: `src/render/ride-view.ts` (`dress`, `setFigure`), `src/composition/wardrobe.ts`, `src/composition/wiring.ts` si un champ est nécessaire
- Test: `src/composition/` (test du module s'il en existe un pour `wardrobe.ts`, sinon `src/render/riders/wardrobe-zones.test.ts` étendu)

**Interfaces:**
- Consumes: `outfitOf`, `paintsOf` (tâche 1).
- Produces: `RideView.dress(kit: Kit): void` (cycliste, inchangé) ; `RideView.dressRunner(kit: Kit): void` : garde le kit, repeint `runner.material` s'il existe, et `setFigure('run')` construit `new Runner(avatar, this.runKit)`.
- Produces: `const bothKits: () => Promise<{ bike: Paints; run: Paints }>` dans `composition/wardrobe.ts`.

- [ ] **Step 1: Test** (`wardrobe-zones.test.ts`) : toutes les zones peintes par les pièces de `RUN_SLOTS` existent dans `REGION`, et `finishesOf({ shoe: { color: 0x112233 } })` donne `runUpper.color === 0x112233` (la tige suit les chaussures) ; sans `shoe`, elle suit le maillot.
- [ ] **Step 2: Implémenter** `dressRunner` ; dans `composition/wardrobe.ts`, `dressRide` appelle `view.dress(bike)` **et** `view.dressRunner(run)` ; `rideViews.on('ready')` fait de même.
- [ ] **Step 3: Lancer** `npx vitest run src/render src/composition`, `npm run typecheck`, `npm run lint` : verts.
- [ ] **Step 4: Commit** `Route : le coureur à pied porte sa tenue`.

### Task 3: Le garage montre le coureur en mode course

**Files:**
- Modify: `src/render/garage/garage-view.ts`, `src/composition/garage-kit.ts`, `src/composition/wiring.ts`, `src/composition/devices.ts` (`sportChanged`), `src/composition/wardrobe.ts`
- Test: `src/render/garage/garage-rider.test.ts` (étendre), un test de `GarageView` si le fichier en a un

**Interfaces:**
- Consumes: `loadRunnerAvatar()` (`render/core/assets.ts`), `GarageRider` (déjà paramétré par son modèle source).
- Produces: `GarageView.setSport(sport: WardrobeSport): void` ; `GarageView.dress(bike: Kit, run: Kit): void` (remplace `dress(kit)` : cycliste et vélo reçoivent `bike`, coureur et paillasson de chaussures `run`) ; dans `Wiring` : `garageSport?: (sport: WardrobeSport) => void` (posé par `garage-kit.ts`) et `applySportOutfit: () => void` (posé par `composition/wardrobe.ts`, appelé par `devices.ts` dans `sportChanged` et à la fin de `composeWardrobe`).

- [ ] **Step 1: Test** (`garage-rider.test.ts`) : deux `GarageRider` construits sur le même faux avatar sont indépendants (`dress` de l'un ne change pas l'autre) et `setWorn` s'applique à celui qu'on appelle.
- [ ] **Step 2: Implémenter** dans `GarageView` : un second `GarageRider` créé au premier `setSport('run')` après `await loadRunnerAvatar()` (échec : `console.warn`, le cycliste reste, comme `RideView.setFigure`) ; un accesseur privé `active` utilisé partout où `this.rider` l'est aujourd'hui (`show`, `setItems`, `setRiderHidden`, projection, `settling`, `idleWakeMs`, `crankAngle`) ; l'autre est `group.visible = false` ; `setItems` mémorise `hr`/`footpod` pour le coureur créé après coup ; `dress` mémorise les deux kits pour le même motif.
- [ ] **Step 3: Brancher** : `garage-kit.ts` pose `w.garageSport = (s) => view?.setSport(s)` et l'appelle à l'`attach` avec `w.devicesView.sport` ; `composeWardrobe` définit `applySportOutfit` (garage + portrait, tâche 4) ; l'habillage du garage (`dress` de `garage-kit.ts:290`) passe les deux kits.
- [ ] **Step 4: Lancer** `npx vitest run src/render/garage src/composition`, `npm run typecheck`, `npm run lint` : verts.
- [ ] **Step 5: Commit** `Garage : le coureur à pied remplace le cycliste en mode course`.

### Task 4: Portrait et miroir selon le sport

**Files:**
- Modify: `src/render/riders/rider-portrait.ts`, `rider-portrait-render.ts`, `rider-stage.ts`, `src/composition/devices.ts` (`dressPortrait`), `src/composition/wiring.ts`
- Test: `src/render/riders/rider-portrait.test.ts` (étendre)

**Interfaces:**
- Produces: `riderPortrait(size?: number, kit?: Kit, sport?: WardrobeSport): Promise<string>` : la clé de l'image distingue `'run'` de `'bike'` (même sans kit) ; `renderRiderPortrait(size, kit, sport)` : en `'run'`, `Runner` immobile (`animate(0, 0, 'stand', 0)`) cadré sur la tête comme le cycliste ; `createRiderStage(canvas, kit, sport)` et `RiderStage.paint(kit)` inchangé ; `Wiring.dressPortrait: (kit?: Paints, sport?: WardrobeSport) => void`.

- [ ] **Step 1: Test** : `riderPortrait(512, kit, 'run')` et `riderPortrait(512, kit, 'bike')` ne partagent pas leur entrée dans `pending` ni leur nom d'image en cache ; la clé du vélo sans sport reste celle d'avant (les images déjà gardées servent encore).
- [ ] **Step 2: Implémenter** ; `dressPortrait` garde son compteur `portraits` (le plus récent gagne).
- [ ] **Step 3: Brancher** : `applySportOutfit` et `keeper.on('changed')` refont le portrait avec `paintsOf(outfitOf(current, sport))` du sport du garage (`w.devicesView.sport`).
- [ ] **Step 4: Lancer** `npx vitest run src/render/riders src/composition`, `npm run typecheck`, `npm run lint` : verts.
- [ ] **Step 5: Commit** `Portrait et miroir : le coureur à pied en mode course`.

### Task 5: L'écran « Ma tenue » suit le sport

**Files:**
- Modify: `src/ui/progress/closet-model.ts`, `closet-screen.ts`, `discovery-screen.ts`, `src/composition/progress-kit.ts`
- Test: `src/ui/progress/closet-model.test.ts` (étendre)

**Interfaces:**
- Consumes: `slotsOf`, `outfitOf`, `wear`, `choose` (tâche 1) ; `createRiderStage(canvas, kit, sport)` (tâche 4).
- Produces: `ClosetContent.sport: WardrobeSport` et `ClosetContent.outfit` = la tenue de ce sport ; `slotCounts(owned, sport)` ne rend que `slotsOf(sport)` ; `slotLabel(slot: Slot, sport: WardrobeSport): string` (`helmet` + `run` → « Casquette ») ; `ClosetDeps.wear(slot, pieceId)` et `choose` inchangés pour l'écran (la composition ajoute le sport) ; `ClosetDeps.stage(canvas, outfit, sport)`.

- [ ] **Step 1: Tests** : `slotCounts(owned, 'run')` a six entrées dans l'ordre de `RUN_SLOTS` ; `slotCounts(owned, 'bike')` en a onze ; `slotLabel('helmet', 'run') === 'Casquette'`, `slotLabel('helmet', 'bike') === 'Casque'`.
- [ ] **Step 2: Implémenter** ; `closetContent()` lit `w.devicesView.sport` ; `wear` et `take` de `progress-kit.ts` passent ce sport ; `discovery` : « Le porter » passe le sport du garage (`wear` replie les emplacements absents sur le vélo). Les noms de pièces restent ceux du catalogue (« Casque cuivre » porté en casquette : choix assumé, à signaler).
- [ ] **Step 3: Lancer** `npx vitest run src/ui src/domain/progress`, `npm run typecheck`, `npm run lint` : verts.
- [ ] **Step 4: Commit** `Ma tenue : les emplacements et le miroir suivent le sport`.

### Task 6: Nouveautés, documents, scénario de bout en bout

**Files:**
- Create: `src/domain/whatsnew/catalog/2026-12-11-tenue-course.ts`
- Modify: `docs/design/defis.md` (remplacer « La course à pied n'est pas habillée » par la règle de la tenue de course), `docs/design/accueil-garage.md` (une phrase : le personnage du garage change selon le sport), `tools/e2e/scenarios/progress.cjs`, `tools/e2e/README.md` si besoin

**Interfaces:**
- Produces: entrée `kind: 'new'`, `icon: 'layers'`, titre « Une tenue pour la course à pied », texte « Quand tu passes en course à pied, ton coureur enfile sa propre tenue : casquette, short et chaussures de course, choisis parmi tes pièces. » ; `target: { view: 'accueil', label: 'Voir ma tenue' }` ; pas de `featured`.

- [ ] **Step 1: Écrire l'entrée** en copiant `2026-12-04-vestiaire-defis.ts` ; lancer `npx vitest run src/domain/whatsnew --experimental.fsModuleCache=false` : vert.
- [ ] **Step 2: Étendre `progress.cjs`** après « de retour à la tenue » : ouvrir le garage, cliquer `#garage-sport [data-sport="run"]`, rouvrir le vestiaire, vérifier `slots: 6` et le libellé « Casquette », porter une pièce de maillot, relire `localStorage['mamoulinette.wardrobe']` : `runOutfit.jersey` posé et `outfit.jersey` inchangé ; repasser au vélo : onze emplacements. Utiliser `openPage`/`newContext` de `tools/e2e/lib.cjs` (jamais d'appareil fixé).
- [ ] **Step 3: Vérifications locales** : `npm run typecheck`, `npm run lint`, `npx vitest run`, `npm run budget` (≤ 165 Kio ; sinon dire de combien et ce qui a grossi).
- [ ] **Step 4: Commit**, pousser `tenue-course`, ouvrir la PR **vers `main`** (la CI joue `progress.cjs --profile all`) ; compte rendu : « entrée de nouveauté ajoutée : Une tenue pour la course à pied », écarts éventuels sur les cinq profils, et ce que WebKit ne couvre pas (rendu GPU réel du coureur dans le garage, à voir sur appareil).
