# La fiche du coureur au garage : plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (exécution dans la session, sans sous-agent). Steps use checkbox (`- [ ]`) syntax.

**Goal:** toucher le coureur ouvre sa fiche (vélo et course) dans un panneau du garage, la caméra sur lui.

**Architecture:** les textes et règles dans `domain/`, l'orchestration dans `app/garage-rider-sheet.ts` (sur le modèle de `GarageDressing`), l'affichage dans `ui/home/garage-rider-view.ts` + son modèle, le branchement dans `composition/garage-rider.ts`. Les réglages s'écrivent par le même chemin que les fenêtres actuelles.

**Tech Stack:** TypeScript, DOM, Vitest, scénarios Playwright (`tools/e2e/`).

**Spec:** [2026-12-23-fiche-au-garage-design.md](../specs/2026-12-23-fiche-au-garage-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts`.
- Pas de défilement sur 844 × 390, sauf la colonne cardio au-delà de sept zones.
- Étiquette : « Moi · 200 W · 2,50 W/kg » (vélo), « Moi · 5:00 /km » (course).
- Course sans « Enregistrer » ; zones cardiaques gardées seulement si l'échelle est complète et croissante, et seulement si on les a modifiées.
- Ancien menu et scène indisponible : fenêtres « Mon coureur » et « Zones de course » inchangées.
- Les e2e se jouent sur la CI, les cinq profils.

## Review Focus

1. Saisie cardio à moitié faite puis fermeture : rien d'enregistré, les zones d'avant reviennent à la réouverture (tâche 2).
2. Réglage changé ailleurs (compte synchronisé) fiche ouverte : valeurs et étiquette suivent sans écraser une saisie en cours (tâches 2 et 3).
3. Masse figée pendant une sortie : ni −/+ ni saisie ne la changent (tâche 2).
4. Saisie illisible (« abc », FTP 0) : l'ancienne valeur revient dans le champ (tâches 2 et 3).
5. Fiche demandée pendant un départ ou sans scène : pas de panneau, la fenêtre actuelle (ou rien pendant le départ) (tâche 4).

---

### Task 1: Textes et règles partagés

**Files:** Modify `src/domain/workout/zones.ts`, `src/domain/run/pace-zones.ts`, `src/domain/hr/hr-zones.ts`, `src/ui/devices/rider-profile.ts`, `src/ui/devices/run-zones-view.ts` ; Create `src/domain/garage/rider-tag.ts` ; Test à côté de chacun.

**Interfaces:** Produces
- `powerRangeText(z: ZoneRange): string` → « ≤ 111 W », « 112–151 W », « ≥ 242 W »
- `paceRangeText(z: PaceZoneRange): string` → « plus lent que 6:24 », « 6:24 – 5:40 », « 4:32 et plus vite »
- `typedHrScale(raw: readonly string[]): HrScale | undefined | null` (tout vide : `undefined` ; échelle impossible : `null`) et `DEFAULT_HR_CEILINGS = 4`
- `riderTag(sport: 'bike' | 'run', v: { ftpW: number; massKg: number; paceSPerKm: number }): string`

- [ ] Tests d'abord :

```ts
expect(zoneRangesW(200).map(powerRangeText)).toEqual(['≤ 111 W', '112–151 W', '152–181 W', '182–211 W', '212–241 W', '≥ 242 W']);
expect(paceRangeText(paceZoneRanges(300)[0]!)).toBe('plus lent que 6:24');
expect(paceRangeText(paceZoneRanges(300)[5]!)).toBe('4:32 et plus vite');
expect(typedHrScale(['', '', '', ''])).toBeUndefined();
expect(typedHrScale(['150', '140', '170', '182'])).toBeNull();
expect(typedHrScale(['142', '', '170', '182'])).toBeNull();
expect(typedHrScale([' 142 ', '156', '170', '182'])).toEqual([142, 156, 170, 182]);
expect(riderTag('bike', { ftpW: 200, massKg: 80, paceSPerKm: 300 })).toBe('Moi · 200 W · 2,50 W/kg');
expect(riderTag('run', { ftpW: 200, massKg: 80, paceSPerKm: 300 })).toBe('Moi · 5:00 /km');
```

- [ ] `npx vitest run src/domain` : échec attendu (fonctions absentes).
- [ ] Implémenter, puis remplacer les copies dans `rider-profile.ts` et `run-zones-view.ts` (mêmes textes à l'écran).
- [ ] `npx vitest run src/domain src/ui` et `npx tsc --noEmit` : verts. Commit.

### Task 2: `GarageRiderSheet` (app)

**Files:** Create `src/app/garage-rider-sheet.ts`, `src/app/garage-rider-sheet.test.ts`.

**Interfaces:** Consumes la tâche 1, `MASS_LIMITS`, `FTP_LIMITS`, `THRESHOLD_PACE_LIMITS`, `clampValue`, `parsePace`. Produces

```ts
export interface RiderSheetState { sport: 'bike' | 'run'; ftpW: number; massKg: number; massLocked: boolean; paceSPerKm: number; heart: readonly string[]; heartInvalid: boolean }
export interface RiderSheetDeps {
  values: { sport(): 'bike' | 'run'; chooseSport(s): void; ftpW(): number; massKg(): number; massLocked(): boolean; setFtp(v: number): void; setMass(v: number): void; paceSPerKm(): number; setPace(v: number): void };
  heart: { current(): HrScale | undefined; load(): Promise<void>; set(s: HrScale | undefined): void; import(done: () => void): void };
  stage: { dress(): void; leave(): void };
  view: { setFocus(f: 'room' | 'rider'): void; setSpin(deg: number): void };
  panel: { show(s: RiderSheetState): void; hide(): void };
}
export class GarageRiderSheet {
  get isOpen(): boolean; open(): void; close(): void; refresh(): void; spin(deltaDeg: number): void;
  sport(s): void; mass(v: number): void; stepMass(d: -1 | 1): void; ftp(v: number): void; stepFtp(d: -1 | 1): void;
  pace(text: string): void; stepPace(d: -1 | 1): void; // 1 : seuil plus lent de 5 s ; -1 : plus rapide
  heartCeiling(i: number, text: string): void; importHeart(): void;
}
```

- [ ] Tests d'abord (doublures qui notent les appels) : « ouvrir l'habille, pose le panneau puis cadre » ; « fermer rend caméra, rotation et place » ; « la masse figée ne change pas » ; « une FTP hors bornes est ramenée, une saisie illisible garde l'ancienne » ; « stepPace(-1) sur 300 donne 295 » ; « pace('abc') ne change rien mais réaffiche » ; « cardio : rien d'écrit tant que l'échelle est incomplète, puis `[142,156,170,182]` » ; « cardio tout effacé : `set(undefined)` » ; « une saisie incomplète est abandonnée à la réouverture » ; « refresh reprend les zones venues d'ailleurs, sauf saisie invalide en cours » ; « l'onglet Course charge les zones puis les montre ».
- [ ] Échec attendu, implémenter (`panel.show` avant `view.setFocus`, comme `GarageDressing.open`), `npx vitest run src/app/garage-rider-sheet` vert. Commit.

### Task 3: La vue du panneau

**Files:** Create `src/ui/home/garage-rider-model.ts` (+ test), `src/ui/home/garage-rider-view.ts`, `src/ui/home/garage-rider.css` ; Modify `index.html` (aside `#garage-rider`, `data-side="right" data-scrimless`, corps `#garage-rider-body`, caché en ancien menu), `src/ui/home/garage-panels.ts` (`'rider'`), `src/ui/home/home.css` (liste des éléments cachés en ancien menu).

**Interfaces:** Consumes `RiderSheetState`, `powerRangeText`, `paceRangeText`, `wattsPerKg`, `formatPace`, `setupWheel`. Produces
- `riderPanel(s: RiderSheetState): { kicker: 'Cycliste' | 'Coureur'; wkg: string; power: { id; label; range; share }[]; pace: { text: string; zones: { id; label; range }[] }; heart: { n: number; from: string; value: string | undefined }[]; heartError: string }` (`share` : borne haute / `top`, `top` = 1,2 × le bas de Z6)
- `new GarageRiderView(host, kicker, signals, wheel?: (req) => void)` puis `render(s)` ; `signals` = les gestes de `GarageRiderSheet`.

- [ ] Tests du modèle : pour FTP 200 / 80 kg : `wkg === '2,50'`, `power[0].share` ≈ 111/290, `power[5].share === 1` ; cardio `['130','145','160','175']` : cinq lignes, `heart[1].from === '131'`, dernière sans `value` et `from === '176'` ; `heartInvalid` : message « Zones cardiaques : remplis chaque plafond, de plus en plus haut (30 à 250 bpm). ».
- [ ] Échec, implémenter le modèle puis la vue : DOM construit une fois par onglet, valeurs mises à jour en place, un champ qui a le focus n'est pas réécrit ; au tactile (`pointer: coarse`), masse et FTP s'ouvrent sur la roulette.
- [ ] `npx vitest run src/ui/home`, lint, `tsc` verts. Commit.

### Task 4: Branchement au garage

**Files:** Create `src/composition/garage-rider.ts` ; Modify `src/composition/garage-kit.ts`, `rider.ts` (`w.wheel`, `w.riderChanged`, `saveRunPace(w, s)` exporté et repris par `run-zones.ts`), `wiring.ts`, `progress.ts`, `progress-kit.ts`, `src/ui/devices/rider-profile.ts` (option `onRefresh`), `src/ui/home/garage-spots.ts` (`rider` : `always`).

**Interfaces:** Produces `w.openGarageRider?: () => boolean` (faux : scène pas prête, accueil caché, départ), `w.riderChanged: () => void`.

- [ ] `composeGarageRider` : la fiche, sa vue, l'étiquette (`riderTag`, rafraîchie par `w.riderChanged` et `w.garageSport`), barre « Rouler » et étiquettes cachées (`data-rider-sheet` sur `.home`).
- [ ] `garage-kit` : toucher le personnage, un seul panneau à la fois (vestiaire, vitrine, porte), croix et Échap, toucher hors de lui, glisser et flèches, départ, `hashchange`, accueil caché, préchargement du vestiaire suspendu. Sans ouverture possible hors départ : `w.riderProfile.open()`.
- [ ] Progression « Ma fiche » : se ferme et ouvre le panneau ; sinon la fenêtre. Pastille sans Progression : panneau, sinon fenêtre.
- [ ] `npx vitest run`, lint, `tsc`, `npm run budget` verts. Captures desktop et 844 × 390 (skill `design-iteratif`), défauts corrigés. Commit.

### Task 5: Scénarios, nouveauté, docs

**Files:** Modify `tools/e2e/scenarios/garage.cjs`, `progress.cjs`, `runzones.cjs`, `docs/design/accueil-garage.md`, `docs/design/progression.md` ; Create `src/domain/whatsnew/catalog/2026-12-23-fiche-au-garage.ts`.

- [ ] `garage` : au repos l'étiquette ; toucher le personnage → `#garage-rider` ouvert, tient à l'écran, sans défiler, « Rouler » caché ; FTP + → valeur et stockage ; onglet Course → sport du garage, zones ; Échap → focus sur le personnage.
- [ ] `progress` : « Ma fiche » ferme la Progression et ouvre le panneau (fenêtre si la scène a échoué).
- [ ] `runzones` : les mêmes règles dans le panneau (pas, saisie, échelle refusée, gardées après rechargement), puis la fenêtre en ancien menu.
- [ ] Entrée `improved`, `npx vitest run src/domain/whatsnew`. Docs à jour.
- [ ] Commit, push, `gh api -X POST repos/{owner}/{repo}/actions/workflows/e2e.yml/dispatches -f ref=claude/sharp-bell-gx89yo`, attendre le résultat, corriger.
