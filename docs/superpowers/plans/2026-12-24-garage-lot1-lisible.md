# Garage, lot 1 « Lisible » : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** au garage, la séance du jour est prête au tableau, le calendrier du mur disparaît et les noms des amis ne se chevauchent plus.

**Architecture:** la séance choisie par défaut est une règle pure (`domain/workout/`) appliquée par une classe d'`app/` qui garde le choix fait à la main ; l'objet `calendar` sort de la scène et « À venir » s'ouvre par le bandeau de la porte ; le placement des noms est une fonction pure (`domain/garage/`) que la vue applique.

**Tech Stack:** TypeScript, Three.js, Vitest, scénarios Playwright (`tools/e2e`).

**Spec:** [docs/superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md](../specs/2026-12-24-garage-tableau-porte-amis-design.md). Ce plan couvre le lot 1. Les lots 2 (la porte) et 3 (inviter) auront leur plan une fois le précédent livré.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; une classe par responsabilité, dépendances injectées, un test à côté ; le branchement va dans `src/composition/`.
- Textes exacts : « Aujourd’hui », « puis mar. 29 : Seuil », « Prévu aujourd’hui », bouton « Rendez-vous ».
- Choix fait à la main : il l'emporte jusqu'au lendemain, y compris après un rechargement. Une séance faite n'est plus choisie d'office ; une séance en retard ne l'est jamais ; s'il y en a plusieurs : la première non faite.
- Nom d'ami : prénom seul, coupé par « … » au-delà d'environ 70 px ; aucun chevauchement entre noms, ni avec « Moi », ni avec le bandeau.
- Cinq profils (desktop, mac, pixel9, iphone13, ipad) ; iPhone 844 × 390 plein écran. Les e2e se jouent sur la CI, jamais en local.
- Budget de lancement : `npm run budget`.
- Apparence : skill `design-iteratif` avant de montrer.
- Textes au tutoiement, sans jargon ; noms venus d'autres coureurs en `textContent`.
- Chaque commit finit par les lignes `Co-Authored-By` et `Claude-Session` de la session.

## Review Focus

1. Application restée ouverte après minuit : le choix d'hier expire, la séance du nouveau jour apparaît au retour (tâche 2).
2. Choix automatique pendant une sortie, une salle d'attente ou sur l'écran Sortie : rien ne change, rien ne démarre tout seul après un arrêt (tâche 2).
3. Séance gardée puis supprimée ou réimportée ailleurs : retour à la séance du jour ou à la sortie libre, sans erreur (tâche 1).
4. Choix enregistré illisible dans le stockage : ignoré (tâche 2).
5. Nom très long près d'un bord sur petit écran : coupé et entier dans l'écran (tâche 5).

**Avant de commencer :** `git fetch --unshallow origin main`, `npm ci --ignore-scripts`. Branche `claude/garage-lot1-lisible`, partie de `claude/garage-tableau-porte-amis` (ou de `main` si la PR #285 est fusionnée).

---

### Task 1: La règle de la séance du jour

**Files:** Create `src/domain/workout/today-choice.ts` et `today-choice.test.ts` ; modify `src/domain/workout/schedule-labels.ts`.

**Interfaces — Produces:**
- `interface KeptChoice { day: string; value: string }`
- `defaultChoice(list: readonly SavedWorkout[], sport: Sport, today: string, kept: KeptChoice | undefined, resolves: (value: string) => boolean): string`
- `planNotes(list: readonly SavedWorkout[], sport: Sport, today: string, choice: string): { today: boolean; next: { day: string; name: string } | undefined }`
- `weekDate(day: string): string` dans `schedule-labels.ts`

- [ ] **Step 1: Écrire les tests** (bibliothèque : séances datées des deux sports autour du `2026-12-24`)
  - `defaultChoice` : la première séance du jour non faite, du sport demandé ; `''` si aucune, si elle est faite ou en retard ; le choix gardé du jour l'emporte, `''` compris (sortie libre) ; un choix d'hier est ignoré ; un choix du jour que `resolves` refuse est ignoré.
  - `planNotes` : `today` vrai seulement si `choice` est une séance non faite prévue ce jour ; `next` = première séance à venir (7 jours, `agenda().upcoming`) du sport, autre que `choice`.
  - `weekDate('2026-12-29') === 'mar. 29'`, `weekDate('2027-01-01') === 'ven. 1er'`.
- [ ] **Step 2:** `npx vitest run src/domain/workout/today-choice` → échec (module absent).
- [ ] **Step 3: Implémenter** sur `agenda()` de `schedule.ts` (sport absent = `ride`).
- [ ] **Step 4:** même commande → vert. Commit `feat(séances): la séance choisie par défaut`.

### Task 2: Garder le choix fait à la main et l'appliquer

**Files:** Create `src/app/today-choice.ts` et `today-choice.test.ts`.

**Interfaces — Consumes:** tâche 1. **Produces:**

```ts
export interface TodayChoiceDeps {
  store: KeyValueStore;
  sessions: () => readonly SavedWorkout[];
  resolves: (value: string) => boolean;
  today: () => string;
  current: () => string;
  /** Une sortie, une course, une séance, un groupe ou un départ en cours, ou l'écran Sortie ouvert. */
  busy: () => boolean;
  select: (value: string) => void;
}
export class TodayChoice {
  static readonly KEY = 'mamoulinette.todayChoice';
  apply(sport: Sport): void;               // select(defaultChoice(…)) seulement s'il diffère de current()
  keep(sport: Sport, value: string): void; // un choix gardé par sport, avec today()
  forget(value: string): void;             // la séance est faite ou archivée : ce choix ne tient plus
}
```

- [ ] **Step 1: Écrire les tests** (stockage en mémoire)
  - `apply` choisit la séance du jour ; ne rappelle pas `select` si elle est déjà choisie.
  - `keep('ride', '')` puis une nouvelle instance sur le même stockage : la sortie libre tient ; le lendemain (`today` avance), `apply` choisit la séance du nouveau jour.
  - `busy()` vrai : `select` n'est jamais appelé.
  - Le choix gardé à vélo n'agit pas en course.
  - `forget` rend la main à la règle ; un stockage contenant `'{oups'` ou `42` est ignoré.
- [ ] **Step 2:** `npx vitest run src/app/today-choice` → échec.
- [ ] **Step 3: Implémenter.** Une seule clé, JSON `{ ride?: KeptChoice, run?: KeptChoice }`.
- [ ] **Step 4:** vert. Commit `feat(séances): le choix du jour se garde sur l’appareil`.

### Task 3: La séance du jour choisie d'office

**Files:** Modify `src/composition/{workout,wiring,calendar-kit,recap}.ts`, `src/ui/editor/workout-editor.ts`, `src/ui/editor/lazy-editor.ts` si le type des options y passe.

**Interfaces — Consumes:** `TodayChoice`, `planNotes`. **Produces** (dans `Wiring`) :
- `pickWorkout(value: string): void` : choix à la main = `keep` puis `chooseWorkout` (rien pendant une séance)
- `planNotes(): { today: boolean; next: string | undefined }`, `next` déjà mis en forme : `puis ${weekDate(day)} : ${name}`
- `todayChoice: Pick<TodayChoice, 'forget'>`

- [ ] **Step 1: Brancher.** `refreshWorkoutChoices` commence par `todayChoice.apply(sport())`, avant `catalog.choices(…)`. `busy` : `rideSession.active`, `w.runActive()`, `workoutSession.running`, `w.group?.group`, `w.departure?.phase` autre que `idle`, `w.router?.current() === 'sortie'`. Rafraîchir aussi quand `[data-view="accueil"]` redevient visible.
- [ ] **Step 2: Les choix à la main** passent par `pickWorkout` : liste de l'accueil, « Rouler » du calendrier, éditeur (clic dans la bibliothèque, enregistrement, « Rouler »). L'ouverture automatique de l'éditeur (`session.on('focused')`) reste `chooseWorkout` : `onFocus(key: string, byHand: boolean)`.
- [ ] **Step 3: `recap.ts`** : séance archivée → `w.todayChoice.forget(\`lib:${id}\`)`.
- [ ] **Step 4: « Ta sortie »** : quand `planNotes().today`, `showTripLine` écrit `Prévu aujourd’hui : ${nom} · ${min} min en ERG` (sans « en ERG » en course).
- [ ] **Step 5:** `npm run typecheck && npm run lint && npx vitest run` → vert. Commit `feat(accueil): la séance du jour est choisie d’office`.

### Task 4: Le mur sans calendrier, le tableau plus haut

**Files:** Modify `src/domain/garage/layout.ts`, `src/domain/group/calendar.ts` (+ test), `src/render/garage/{garage-room,garage-view,garage-textures}.ts` (+ `garage-{room,desk,opening,veil}.test.ts`), `src/ui/home/{garage-spots,garage-visitors-view}.ts`, `src/ui/home/home.css`, `src/ui/calendar/calendar.css`, `src/composition/{calendar,calendar-kit,garage-kit,wiring}.ts`.

**Interfaces — Consumes:** `w.planNotes()`. **Produces:**
- `joinedToday(events: readonly Dated[], now: number): boolean` remplace `wallSummary`
- `w.calendar`: `{ open(): void; today(): boolean; onChange(cb): void }`
- `VisitorsActions.events(): void`
- `BoardPage = { session: BoardContent | null; kicker?: string; next?: string }` ; `drawBoard(c, page: BoardPage | null, reveal)` ; `setBoardContent(key, page)`
- `boardCanvasSize(): { w: number; h: number }`

- [ ] **Step 1: Tests**
  - `joinedToday` : vrai pour un rendez-vous inscrit, non annulé, pas fini, ce jour ; faux sinon.
  - `OBJECTS.board.min[1] <= 0.72` ; `boardCanvasSize()` a le même rapport largeur/hauteur que le plan du tableau (à 1 % près).
  - Retirer `calendar: canvas()` des tests de la pièce.
- [ ] **Step 2:** `npx vitest run src/domain src/render/garage` → échec.
- [ ] **Step 3: Retirer l'objet `calendar`** : disposition (`GarageObject`, `OBJECTS`, `SpotId`, `SPOTS`), maillage et texture, `drawCalendar` / `CalendarPage` / `setCalendar`, bouton, `showCalendar`.
- [ ] **Step 4: La porte reprend les rendez-vous.** Bouton « Rendez-vous » (`.garage-door-events`) dans le bandeau : ferme la porte puis `w.calendar.open()`. Point sur la porte quand `w.calendar.today()`, libellé « La porte du garage : un rendez-vous aujourd’hui ». Sans 3D (`data-garage='failed'`), la pastille « Calendrier » s'affiche.
- [ ] **Step 5: Le tableau.** `board` : `min [-1.4, 0.66, -2]` (à ajuster aux captures) ; textes dimensionnés sur la largeur du canevas ; `kicker` « Aujourd’hui » au-dessus du titre quand `planNotes().today`, `next` en bas, y compris sur « Sortie libre ». Clé du tableau : `[value || nom, today ? 'today' : '', next].filter(Boolean).join('|')`, redessiné aussi quand elle change.
- [ ] **Step 6:** `npm run typecheck && npm run lint && npx vitest run` → vert.
- [ ] **Step 7: `design-iteratif`** : 844 × 390 d'abord, puis desktop et ipad ; tableau avec séance, sortie libre avec « puis », bandeau à trois boutons. Garder les captures avant/après.
- [ ] **Step 8:** commit `feat(garage): le calendrier quitte le mur, le tableau grandit`.

### Task 5: Des noms qui ne se chevauchent jamais

**Files:** Create `src/domain/garage/name-places.ts` et `name-places.test.ts` ; modify `src/ui/home/{garage-visitors-view,garage-spots}.ts`, `src/ui/home/home.css`, `src/composition/garage-kit.ts`.

**Interfaces — Produces:**

```ts
export interface Rect { x: number; y: number; w: number; h: number }
/** `cx` : milieu du nom ; `bottom` : son bas, au-dessus de la tête. */
export interface NameWish { cx: number; bottom: number; w: number; h: number }
export function placeNames(wishes: readonly (NameWish | null)[], o: { width: number; minTop: number; me?: Rect; gap?: number }): { places: (Rect | null)[]; meLow: boolean };
export function shortName(name: string): string; // le prénom
```
`GarageSpotsView.tagRect(spot): Rect | undefined` et `setTagLow(spot, on): void`.

- [ ] **Step 1: Tests**, aux largeurs 1280, 915, 844 et 1194
  - trois noms voulus au même endroit : aucun couple ne se recouvre, chaque `y >= minTop` ;
  - un nom sur « Moi » : il monte ; s'il n'y a pas la place au-dessus, `meLow` est vrai et le nom reste lisible ;
  - un nom près d'un bord : `0 <= x` et `x + w <= width` ;
  - `null` reste `null` ; `shortName('Léa R.') === 'Léa'`.
- [ ] **Step 2:** `npx vitest run src/domain/garage/name-places` → échec.
- [ ] **Step 3: Implémenter** : placer de gauche à droite à la place voulue ; en cas de recouvrement, monter de `h + gap` jusqu'à `minTop`, sinon descendre sous l'obstacle.
- [ ] **Step 4: La vue** écrit `shortName` dans un `span.garage-visitor-name` (`max-width: 70px`, points de suspension ; `aria-label` garde le nom entier), mesure les boutons, applique `placeNames` (`minTop` 112) et rend `meLow` ; « Moi » passe alors sous la tête (`setTagLow`).
- [ ] **Step 5:** tests, types, lint → vert. Capture porte touchée à 844 × 390 : avant, « Léa » et « Marc » se recouvraient.
- [ ] **Step 6:** commit `fix(garage): les noms des amis ne se chevauchent plus`.

### Task 6: Scénarios, nouveautés, docs, PR

**Files:** Modify `tools/e2e/scenarios/{calendar,garage}.cjs`, `tools/e2e/impact.cjs`, `src/domain/whatsnew/catalog/2026-12-23-calendrier-garage.ts`, `docs/design/accueil-garage.md`, `docs/superpowers/specs/2026-12-23-calendrier-design.md` ; create `src/domain/whatsnew/catalog/2026-12-24-seance-du-jour.ts`.

- [ ] **Step 1: `calendar.cjs`** : ajouter à la bibliothèque une séance « Seuil » à +3 jours. Au garage : point sur la porte, `#home-trip-workout` commence par « Prévu aujourd’hui : Endurance 1 h », la clé du tableau contient `lib:w1` et « puis » ; choisir « Sortie libre », recharger : elle tient. Ouvrir « À venir » par la porte puis `.garage-door-events` (compte et visiteur).
- [ ] **Step 2: `garage.cjs`**, étape « porte ouverte » : aucun `.garage-visitor` ne recouvre un autre ni l'étiquette « Moi » ; le bouton « Rendez-vous » est dans l'écran.
- [ ] **Step 3:** relire les scénarios qui sèment une séance du jour (`integrations`, `nolio`, `intervals`, `planreturn`, `schedule`) : elle est désormais choisie d'office, ajuster ce qui supposait « Sortie libre ». Ajouter les nouveaux fichiers aux blocs `garage` et `calendar` d'`impact.cjs` ; `npx vitest run tools/e2e` → vert.
- [ ] **Step 4: Nouveautés.** Nouvelle entrée `new`, « Ta séance du jour est prête » : « Elle t’attend au tableau du garage et part à ton premier coup de pédale. » Réécrire celle du 23 : « Tes rendez-vous à la porte », « Touche la porte du garage puis « Rendez-vous » : tes séances prévues et les sorties de groupe, jour par jour. » `npx vitest run src/domain/whatsnew` → vert.
- [ ] **Step 5: Docs** : le garage et le calendrier décrivent le nouveau tableau et la porte.
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test && npm run build && npm run budget` → vert. Commit, push, PR vers `main` (modèle du dépôt) ; suivre la CI sur les cinq profils et corriger.
