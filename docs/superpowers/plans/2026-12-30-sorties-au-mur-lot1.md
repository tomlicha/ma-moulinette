# Les sorties au mur, lot 1 : le mur — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** au garage, les prochaines sorties de groupe sont des affiches au mur de droite ; on les regarde de face et on agit depuis une barre en bas.

**Architecture :** deux règles pures (`domain/group/`) disent ce qui va au mur et quels gestes propose une sortie ; `app/ride-wall.ts` tient la sélection et envoie les changements à `EventsBook` ; `render/garage/` peint les affiches et ajoute le cadrage « mur » ; deux Vues (`ui/calendar/`) posent les boutons et la barre ; `composition/ride-wall.ts` relie le tout au garage.

**Tech Stack :** TypeScript, three.js (`three/webgpu`), Vite, Vitest, Playwright (CI).

**Spec :** [2026-12-30-sorties-au-mur-design.md](../specs/2026-12-30-sorties-au-mur-design.md). Lots 2 (Proposer, Inviter), 3 (Télécharger) et 4 (Partir tout de suite) : plans à part.

## Global Constraints

- Rien dans `src/main.ts` ; couches `shared < domain < infra < app < ui, render` (ESLint) ; une classe, une responsabilité, un test à côté.
- « Proposer une sortie » et « Inviter » ouvrent les écrans d'aujourd'hui (panneau du calendrier).
- L'ancien menu et le garage sans 3D gardent le panneau du calendrier.
- La salle d'attente, « Rouler avec d'autres » et les règles du serveur ne changent pas.
- Rien de plus au lancement : tout se charge avec `calendar-kit` ou `garage-kit` (`npm run budget`).
- Seules les affiches visibles ont une texture.
- Cibles de 44 px au moins ; les quatre affiches au-dessus de la barre sur desktop (1280 × 800), mac, pixel9 (915 × 412), iphone13 (844 × 390), ipad (1194 × 834).
- Mots du cycliste, tutoiement. Libellés : « Entrer », « J’y serai », « Non merci », « Je n’y serai plus », « Inviter », « Annuler » puis « Confirmer l’annulation », « Brancher », « Rejoindre », « Ajouter à mon agenda », « Proposer une sortie », « Sorties ».
- Les e2e ne se jouent que sur la CI. En local : `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run budget`.
- Chaque commit finit par les lignes d'attribution de la session.

## Review Focus

1. La sortie choisie disparaît pendant qu'on est face au mur (finie, retirée) : une autre est choisie, la page reste valide (tâche 5).
2. Double toucher sur « J’y serai » ou « Confirmer l’annulation » pendant l'envoi : un seul envoi (tâche 5).
3. « Annuler » touché une fois, puis une autre affiche : la confirmation est oubliée (tâche 5).
4. L'ami posé dans la barre se déconnecte : la barre revient à la sortie choisie (tâche 5).
5. Nom de séance de 80 caractères : deux lignes au plus sur l'affiche, rien ne déborde (tâche 3).

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/domain/group/ride-wall.ts` | nouveau : quelles sorties, par page de trois, laquelle est choisie |
| `src/domain/group/ride-actions.ts` | nouveau : `eventActions` (déplacé de `ui/calendar/calendar-model.ts`) et les gestes de la barre |
| `src/render/garage/session-mounts.ts` | nouveau : la séance en montagnes |
| `src/render/garage/ride-poster.ts` | nouveau : peint une affiche de sortie ou « Proposer une sortie » |
| `src/domain/garage/layout.ts`, `src/render/garage/{garage-camera,garage-room,garage-view}.ts` | les quatre emplacements, le cadrage « mur », le bureau qui se cache |
| `src/app/ride-wall.ts` | nouveau : ouvert ou non, choix, ami dans la barre, changements |
| `src/ui/calendar/wall-model.ts` | nouveau : les textes de la barre et des affiches |
| `src/ui/calendar/{wall-view,ride-bar-view}.ts`, `wall.css` | nouveaux : les boutons sur les affiches, le titre, la croix, la barre |
| `src/composition/ride-wall.ts` | nouveau : relie le mur au carnet, au garage et aux écrans d'aujourd'hui |
| `src/composition/{wiring,calendar,calendar-kit,garage-kit}.ts`, `src/ui/home/{garage-spots,garage-visitors-view}.ts` | les entrées |

---

### Task 1: Ce qui va au mur, et les gestes d'une sortie

**Files:**
- Create: `src/domain/group/ride-wall.ts`, `ride-wall.test.ts`, `ride-actions.ts`, `ride-actions.test.ts`
- Modify: `src/ui/calendar/calendar-model.ts` (retirer `eventActions` et `EventAction`, les réexporter depuis le domaine), `calendar-model.test.ts` (les tests de `eventActions` déménagent)

**Interfaces (Produces):**

```ts
// ride-wall.ts
export const WALL_SLOTS = 3;
export function wallRides<E extends Dated>(events: readonly E[], now: number): E[];            // pas finies, par startAt
export function wallSelection(ids: readonly string[], picked: string | undefined, sign: string | undefined): string | undefined;
export function wallPage<E extends { id: string }>(rides: readonly E[], selected: string | undefined): { rides: E[]; hasPrev: boolean; hasNext: boolean };
export function wallStep(rides: readonly { id: string }[], selected: string | undefined, dir: -1 | 1): string | undefined; // la première de la page voisine
// ride-actions.ts
export interface RideLike { startAt: number; durationS: number; joined: boolean; mine: boolean; cancelled: boolean; visibility: EventVisibility; invitedBy?: string | undefined }
export type EventAction = 'enter' | 'join' | 'leave' | 'cancel' | 'decline';
export function eventActions(e: RideLike, now: number): EventAction[];                          // comportement inchangé
export type RideGesture = EventAction | 'invite';
export interface RideGestures { main?: RideGesture; others: RideGesture[] }
export function rideGestures(e: RideLike, now: number): RideGestures;
```

- [ ] **Step 1: tests en échec**

```ts
// ride-wall.test.ts — rides 'a'…'e', NOW fixe
expect(wallRides([late, over, soon, cancelled], NOW).map((e) => e.id)).toEqual(['soon', 'cancelled', 'late']);
expect(wallSelection(['a', 'b'], 'b', 'a')).toBe('b');
expect(wallSelection(['a', 'b'], 'gone', 'b')).toBe('b');
expect(wallSelection(['a', 'b'], undefined, 'gone')).toBe('a');
expect(wallSelection([], 'a', 'a')).toBeUndefined();
expect(wallPage(five, 'd')).toEqual({ rides: [d, e], hasPrev: true, hasNext: false });
expect(wallPage(five, undefined)).toEqual({ rides: [a, b, c], hasPrev: false, hasNext: true });
expect(wallStep(five, 'b', 1)).toBe('d');
expect(wallStep(five, 'e', -1)).toBe('a');
expect(wallStep(five, 'a', -1)).toBeUndefined();
```

```ts
// ride-actions.test.ts — rideGestures
// d'un autre, pas inscrit          → { main: 'join', others: [] }
// + invitedBy                      → { main: 'join', others: ['decline'] }
// d'un autre, inscrit, 'all'       → { others: ['invite', 'leave'] }
// d'un autre, inscrit, 'friends'   → { others: ['leave'] }
// la mienne, à venir               → { main: 'invite', others: ['cancel'] }
// la mienne, salle ouverte avant l'heure → { main: 'enter', others: ['invite', 'cancel'] }
// annulée, ou finie                → { others: [] }
```

- [ ] **Step 2:** `npx vitest run src/domain/group src/ui/calendar` → échec (modules absents).
- [ ] **Step 3:** écrire les deux modules. « Inviter » suit `invitable` (`calendar.ts`) : la mienne, ou inscrit à une sortie `all`.
- [ ] **Step 4:** même commande → vert ; `npx tsc --noEmit` → rien.
- [ ] **Step 5:** commit `feat(sorties): ce qui va au mur et les gestes d'une sortie`.

### Task 2: La séance en montagnes

**Files:** Create: `src/render/garage/session-mounts.ts`, `session-mounts.test.ts`

**Interfaces (Produces):**

```ts
/** `points` : [x de 0 à 1 dans la largeur, hauteur de 0 à 1] ; `snow` : sommet enneigé. */
export interface Mount { points: readonly (readonly [number, number])[]; snow: boolean }
export function sessionMounts(workout: Workout, ftpW: number): Mount[];
```

Règle (celle des maquettes). Bloc = un palier : part `d / total`, puissance `p` en part de FTP (moyenne de `from` et `to` ; watts divisés par `ftpW` ; `free` = 0,55). Les blocs voisins de moins de 0,04 du total se réunissent (moyenne pondérée par la durée). Hauteur `h = min(1, max(0.1, (p - 0.25) / 0.73))`. Un bloc de moins de 0,09 : un seul point au milieu, à `0.62 h`. Sinon les points `(0.04, 0.62h) (0.3, 0.9h) (0.52, h) (0.7, 0.86h) (0.96, 0.6h)`, x relatif au bloc. `snow` si `p >= 0.85`.

- [ ] **Step 1: tests en échec**

```ts
// 10 min à 0.55, 20 min à 0.95, 5 min à 0.5, 20 min à 0.95, 5 min à 0.4, FTP 250
expect(m.filter((x) => x.snow)).toHaveLength(2);
expect(width(m[1])).toBeCloseTo(width(m[3]));
expect(m[2].points).toHaveLength(1);                       // 5 min sur 60 : une épaule
// 40 paliers de 30 s alternant 1.2 et 0.5, entre deux blocs de 20 min
expect(m).toHaveLength(3); expect(peak(m[1])).toBeCloseTo((0.85 - 0.25) / 0.73);
// cible en watts : 225 W à FTP 250 → même montagne que 0.9 de FTP
// palier `free` seul → un sommet à (0.55 - 0.25) / 0.73 ; aucune durée → []
```

- [ ] **Step 2:** `npx vitest run src/render/garage/session-mounts.test.ts` → échec.
- [ ] **Step 3:** écrire `sessionMounts`.
- [ ] **Step 4:** même commande → vert.
- [ ] **Step 5:** commit `feat(sorties): la séance en montagnes`.

### Task 3: Peindre une affiche

**Files:** Create: `src/render/garage/ride-poster.ts`, `ride-poster.test.ts`

**Interfaces:**
- Consumes: `Mount` (tâche 2), `posterPalette(courseId)` (`poster-art.ts`).
- Produces:

```ts
export type PosterArt = { kind: 'session'; mounts: readonly Mount[] } | { kind: 'course'; relief: readonly number[] };
export type WallPoster =
  | { kind: 'ride'; courseId: string; art: PosterArt; title: string; when: string; badge?: string | undefined; cancelled: boolean }
  | { kind: 'propose' };
export const WALL_POSTER_SIZE = { w: 700, h: 980 } as const;
export function drawWallPoster(c: HTMLCanvasElement, p: WallPoster): Promise<void>;
```

Dessin : papier `#fbf1dc` ; illustration (ciel, soleil à gauche, crêtes avec leur ombre décalée, deux collines, route en lacets, petits sapins) ; titre en capitales Barlow Condensed 86 px, deux lignes au plus, réduit jusqu'à tenir ; jour et heure 58 px en `#b3261e` ; pastille `badge` 48 px sombre en haut à gauche ; `cancelled` : « ANNULÉE » en bandeau en travers. `propose` : cadre pointillé, « + » et « PROPOSER / UNE SORTIE » en rouge.

- [ ] **Step 1: tests en échec** (canevas factice de `garage-textures.test.ts`, qui note chaque texte écrit)

```ts
// affiche complète → textes : 'SEUIL 2 × 20', 'DIMANCHE · 18:30', 'Ta sortie'
// cancelled: true → 'ANNULÉE'
// propose → 'PROPOSER' et 'UNE SORTIE', aucun autre texte que « + »
// titre de 80 caractères → au plus deux lignes, chacune dans [0, 700]
```

- [ ] **Step 2:** `npx vitest run src/render/garage/ride-poster.test.ts` → échec.
- [ ] **Step 3:** écrire `drawWallPoster` ; attendre la police comme `drawPoster` (`document.fonts.load`).
- [ ] **Step 4:** vert.
- [ ] **Step 5:** commit `feat(sorties): le dessin des affiches du mur`.

### Task 4: Le mur dans la scène

**Files:**
- Modify: `src/domain/garage/layout.ts`, `src/render/garage/garage-camera.ts`, `garage-room.ts`, `garage-view.ts`
- Test: `garage-camera.test.ts`, `garage-room.test.ts`

**Interfaces:**
- Consumes: `WallPoster`, `drawWallPoster`.
- Produces:

```ts
// layout.ts : quatre boîtes au mur de droite, 0,56 × 0,784 m, x 2,96..3, centre y 1,6 et z = -1,52 + i × 0,66
export const WALL_POSTERS: readonly Box[];
// garage-camera.ts
export interface Band { top: number; bottom: number }              // parts de la hauteur d'écran laissées aux affiches
export function wallFrame(aspect: number, band: Band): CameraFrame; // GarageFocus gagne 'wall' ; frameFor(…, band?)
// garage-view.ts
setWall(posters: readonly (WallPoster | undefined)[]): Promise<void>; // index = emplacement ; repeint seulement ce qui change
setWallBand(band: Band): void;                                       // défaut { top: 0.14, bottom: 0.74 }
wallRects(): (ScreenRect | null)[];                                  // les quatre emplacements
```

`wallFrame` : caméra de niveau regardant +x, focale 36 ; distance au plan des affiches = la plus grande de « les quatre tiennent en largeur avec 4 % de marge de chaque côté » et « une affiche tient dans la bande » ; hauteur choisie pour que le centre des affiches tombe au milieu de la bande.

Scène : chaque emplacement est un groupe (cadre sombre + plan peint), caché s'il est vide ; l'emplacement `propose` n'est montré que si le cadrage demandé est `wall`. Face au mur : bureau et personnage cachés (le bureau devient un groupe à part, sorti de la fusion de la pièce).

- [ ] **Step 1: tests en échec**

```ts
// garage-camera.test.ts — pour 1280×800, 915×412, 844×390, 1194×834 et une fenêtre 750×1000, bande {0.14, 0.74}
// chaque coin de WALL_POSTERS projeté (THREE.PerspectiveCamera posée d'après wallFrame) : 0 ≤ x ≤ 1, 0.14 ≤ y ≤ 0.74 (±0.005)
// garage-room.test.ts
// les quatre emplacements sont cachés au départ ; cacher le bureau retire des maillages ; « tient en peu de maillages » reste vrai
```

- [ ] **Step 2:** `npx vitest run src/render/garage` → échec.
- [ ] **Step 3:** écrire ; `buildGarageRoom` reçoit `wall: HTMLCanvasElement[]` et rend `wall` (groupe et texture par emplacement) et `desk`.
- [ ] **Step 4:** vert ; `npx tsc --noEmit` → rien.
- [ ] **Step 5:** commit `feat(sorties): affiches et cadrage du mur de droite`.

### Task 5: L'état du mur

**Files:** Create: `src/app/ride-wall.ts`, `ride-wall.test.ts`

**Interfaces:**
- Consumes: tâche 1 ; `GroupEvent`, `EventChange`, `EventsFailure`, `EventsStatus` ; `signEvent` ; `Visitor`.
- Produces:

```ts
export interface WallBook { readonly events: readonly GroupEvent[]; readonly status: EventsStatus; readonly canPlan: boolean; change(c: EventChange): Promise<{ ok: true } | { ok: false; reason: EventsFailure }> }
export interface WallDeps { book: WallBook; friends(): readonly Visitor[]; now(): number; cancelled(id: string): void }
export interface WallState { open: boolean; rides: readonly GroupEvent[]; selected?: GroupEvent | undefined; hasPrev: boolean; hasNext: boolean; friend?: Visitor | undefined; confirming: boolean; failure?: EventsFailure | undefined; notice?: string | undefined }
export interface WallEntry { ride?: string; friend?: number }
export class RideWall {
  constructor(deps: WallDeps);
  get state(): WallState;                 // fermé : la première page, sans ami ni confirmation
  onChange(cb: () => void): void;
  open(at?: WallEntry): void;
  close(): void;
  pick(id: string): void;
  step(dir: -1 | 1): void;
  act(action: 'join' | 'leave' | 'decline' | 'cancel'): Promise<void>; // sur la sortie choisie
  say(notice: string): void;              // oublié au prochain choix
  refresh(): void;                        // carnet, amis ou heure changés
}
```

- [ ] **Step 1: tests en échec** (carnet factice)

```ts
// open() choisit la sortie de l'enseigne ; open({ ride: 'e' }) montre la page de 'e'
// step(1) change de page et choisit sa première
// act('join') envoie { join: id } ; un refus 'full' se lit dans state.failure
// act('cancel') une fois : confirming, rien d'envoyé ; deux fois : { cancel: id } puis deps.cancelled(id)
// (Review 1) la choisie retirée du carnet, refresh() : une autre est choisie, page non vide
// (Review 2) deux act('join') avant la réponse : un seul change
// (Review 3) act('cancel'), pick(autre), act('cancel') : rien d'envoyé
// (Review 4) open({ friend: 2 }), l'ami quitte friends(), refresh() : state.friend absent, selected présent
```

- [ ] **Step 2:** `npx vitest run src/app/ride-wall.test.ts` → échec.
- [ ] **Step 3:** écrire `RideWall`.
- [ ] **Step 4:** vert.
- [ ] **Step 5:** commit `feat(sorties): l'état du mur`.

### Task 6: Les mots de la barre et des affiches

**Files:**
- Create: `src/ui/calendar/wall-model.ts`, `wall-model.test.ts`
- Modify: `calendar-model.ts` (extraire `shortDay(startAt, now): string` de `signContent` : « Aujourd’hui », « Demain », « Sam. 26 »)

**Interfaces:**
- Consumes: `rideGestures`, `countdownText`, `durationText` (`online-model.ts`), `initials`, `ridersText`, `timeText`, `failureText`.
- Produces:

```ts
export type BarAct = RideGesture | 'plug' | 'ics' | 'join-friend' | 'invite-friend' | 'propose';
export interface BarButton { act: BarAct; label: string; detail?: string | undefined; main: boolean }
export interface BarContent { title: string; sub?: string | undefined; riders: string[]; buttons: BarButton[]; note?: string | undefined }
export interface Block { text: string; plug: boolean }
export function rideBar(e: GroupEvent, ctx: { now: number; courseName: string; block?: Block | undefined; confirming: boolean }): BarContent;
export function friendBar(v: Visitor, canInvite: boolean): BarContent;
export function emptyBar(status: EventsStatus, canPlan: boolean): BarContent;
export function posterTexts(e: GroupEvent, now: number): { title: string; when: string; badge?: string | undefined; cancelled: boolean };
export function posterLabel(e: GroupEvent, now: number): string;   // « Sweet spot, Aujourd’hui 18:30, Léa t’invite »
export function wallSubtitle(connected: boolean, online: number): string; // « 3 amis en ligne », « 1 ami en ligne », « aucun ami en ligne », « » hors salle
```

- [ ] **Step 1: tests en échec**

```ts
// rideBar : sub « Col des Érables · 50 min · 2 inscrits » ; riders ['L', 'TL']
// salle ouverte, 5 min 42 avant : { act: 'enter', label: 'Entrer', detail: 'départ dans 5:42', main: true } ; après l'heure : detail 'en cours'
// salle ouverte avec block { text, plug: true } : note = text, bouton principal { act: 'plug', label: 'Brancher' }, pas d'« Entrer »
// confirming : 'Confirmer l’annulation' ; annulée : aucun bouton, note « Ce rendez-vous est annulé. » ; non annulée : un bouton 'ics'
// friendBar : roule → 'Rejoindre' ; sinon avec uid et canInvite → 'Inviter' ; sinon aucun
// emptyBar : 'signed-out' → « Connecte-toi avec Strava… » sans bouton ; 'name' → failureText('name') ; 'unknown' → « On cherche les sorties… » ;
//   'unavailable' sans canPlan → « Impossible de joindre le serveur. » ; 'ok' → titre « Aucune sortie prévue », bouton 'propose'
// posterTexts : ouverte → 'Départ 5:42' ; invitée → 'Marc t’invite' ; la mienne → 'Ta sortie' ; when « Demain · 18:30 »
```

- [ ] **Step 2:** `npx vitest run src/ui/calendar` → échec.
- [ ] **Step 3:** écrire.
- [ ] **Step 4:** vert.
- [ ] **Step 5:** commit `feat(sorties): les mots du mur`.

### Task 7: Les deux Vues

**Files:** Create: `src/ui/calendar/wall-view.ts`, `ride-bar-view.ts`, `wall.css`

**Interfaces:**
- Consumes: `BarContent`, `BarAct`.
- Produces:

```ts
export interface WallViewState { subtitle: string; posters: ({ id: string; label: string; selected: boolean } | { propose: true } | undefined)[]; hasPrev: boolean; hasNext: boolean }
export class WallView {
  constructor(host: HTMLElement, actions: { close(): void; everyone(): void; pick(id: string): void; propose(): void; step(dir: -1 | 1): void });
  render(s: WallViewState | undefined): void;          // undefined : le mur est quitté
  place(rects: readonly ({ x: number; y: number; w: number; h: number } | null)[]): void;
  focus(): void;                                        // l'affiche choisie
  band(sceneHeight: number): { top: number; bottom: number }; // entre le titre et la barre, en parts
}
export class RideBarView { constructor(host: HTMLElement, onAct: (act: BarAct) => void); render(b: BarContent | undefined): void }
```

Apparence : maquettes W2, W3 (titre pastille blanche en haut à gauche, croix 44 px en haut à droite, affiche choisie cerclée d'orange `--accent` avec liseré blanc, barre blanche 80 px à 12 px du bas sur téléphone et 108 px à 24 px ailleurs, `left/right` comme `.home-trip` ; geste principal orange). Flèches rondes de 44 px à cheval sur les bords extérieurs des trois affiches. Glissé horizontal de plus de 40 px : page voisine ; en deçà de 10 px : un toucher. Le focus survit à un nouveau rendu.

- [ ] **Step 1:** écrire les Vues et `wall.css` (importé par `wall-view.ts`). Pas de règle métier, donc pas de test unitaire : les scénarios de la tâche 10 les couvrent.
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint` → rien.
- [ ] **Step 3:** commit `feat(sorties): les vues du mur`.

### Task 8: Brancher le mur

**Files:**
- Create: `src/composition/ride-wall.ts`
- Modify: `src/composition/wiring.ts`, `calendar.ts`, `calendar-kit.ts`, `garage-kit.ts`, `index.html` (un hôte `#garage-wall` dans `.home`)

**Interfaces:**
- Consumes: tâches 1 à 7.
- Produces:

```ts
// wiring.ts
export interface WallScene {
  hang(posters: readonly (WallPoster | undefined)[]): void;   // gardé et reposé quand la scène renaît
  face(on: boolean, band?: Band): void;
  places(): readonly (ScreenRect | null)[];
  onFrame(cb: () => void): void;
}
// w.calendar gagne
attachWall(scene: WallScene): void;
openWall(f: FriendsAtDoor, at?: WallEntry): void;
```

Règles de branchement :
- `composeRideWall` reçoit le carnet, les invitations, le panneau et `enter` de `calendar-kit` ; il accroche les affiches à chaque changement du carnet et au rythme de 15 s, chaque seconde face au mur ; emplacements 0 à 2 : `state.rides`, 3 : « Proposer » si `canPlan`.
- Affiche d'une sortie : `posterTexts` ; art `course` (`posterProfile`) si `workout.freeRide`, sinon `session` (`sessionMounts(workout, w.readFtp())`).
- Note de la barre : `state.failure` (par `failureText`), `state.notice` ou le refus de la porte (`f.state().notice`) remplacent celle de `wall-model`.
- « Rejoindre » d'un ami : `f.join(slot)`.
- « Entrer » : `enter(id)` ; la raison du refus (`enterBlock`, qui dit aussi `plug: true` sans trainer) va dans la barre quand le mur est ouvert ; la salle d'attente ouverte ferme le mur. « Brancher » ferme le mur et ouvre le matériel du vélo.
- « Inviter » et « Proposer » : ouvrir le panneau d'aujourd'hui par-dessus le mur avec un `FriendsAtDoor` dont `closed()` ne fait rien (le fermer ramène au mur) ; « Inviter » d'un ami : `invites.start({ uid, name })` ; « Proposer » : le formulaire.
- Titre « Sorties » : `f.everyone()`. Croix et Échap (sans `dialog[open]`) : fermer, `f.closed()`. La porte se ferme d'elle-même (accueil quitté, « Rejoindre ») : le mur se ferme.
- `garage-kit` : `openDoor(rendezvous, opener, at?)` ouvre le mur si `home.dataset.garage === 'ready'`, sinon le panneau comme aujourd'hui. Face au mur : `home.dataset.wall`, qui cache `.home-top`, `.garage-menu`, `.home-trip`, `.garage-spots`, `.garage-visitors-host`. Caméra d'un coup si `reducedMotion` ou `view.slow`. La croix rend le focus à l'ouvreur, sinon à la porte.

- [ ] **Step 1:** écrire `composition/ride-wall.ts` et les branchements. « Amis » et la porte mènent au mur.
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint && npx vitest run` → vert.
- [ ] **Step 3:** vérifier à la main en local avec une capture jetable à 844 × 390 (faux `/api/events`, `/api/me`, `/api/friends`, salle simulée) : au repos, face au mur, retour.
- [ ] **Step 4:** commit `feat(sorties): le mur au garage`.

### Task 9: Les autres entrées

**Files:**
- Modify: `src/domain/garage/layout.ts` (`GarageObject` `'rides'` : `{ min: [2.96, 1.2, -1.8], max: [3, 2, 0.1] }`), `src/ui/home/garage-spots.ts` (`rides: { label: 'Les affiches : les sorties', tag: 'Sorties' }`, avant `computer`), `garage-visitors-view.ts`, `src/composition/garage-kit.ts`
- Test: `src/domain/garage/layout.test.ts` si la liste des objets y est vérifiée

**Interfaces:** `VisitorsActions` devient `{ open(slot: number, from: HTMLElement): void; sign(s: DoorSign, from: HTMLElement): void }`.

- [ ] **Step 1:** les affiches au repos (bouton montré quand il y en a, jamais sans 3D) → mur ; l'enseigne → mur sur sa sortie, salle ouverte : `enter` ; un nom → mur avec l'ami dans la barre.
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint && npx vitest run` → vert.
- [ ] **Step 3:** commit `feat(sorties): affiches, enseigne et noms mènent au mur`.

### Task 10: Scénarios, apparence, nouveauté, livraison

**Files:**
- Modify: `tools/e2e/scenarios/calendar.cjs`, `garage.cjs`, `tenue.cjs` si un nom touché y attend le panneau, `tools/e2e/impact.cjs`, `docs/design/accueil-garage.md`
- Create: `src/domain/whatsnew/catalog/2026-12-30-sorties-au-mur.ts`

- [ ] **Step 1: `calendar.cjs`.** Quand le garage est `ready`, la porte mène au mur : trois sorties et « Proposer » ; la sortie de l'enseigne cerclée ; « J’y serai », « Je n’y serai plus », « Non merci », « Annuler » en deux touchers, agenda (.ics) depuis la barre ; « Entrer » sans trainer dit pourquoi et montre « Brancher » ; avec, la salle d'attente ; « Proposer » et « Inviter » ouvrent le panneau, le fermer ramène au mur ; avec cinq sorties, ‹ › et le glissé ; croix et Échap ramènent, focus rendu ; sans compte, aucune affiche et la barre dit quoi faire. À chaque état face au mur : affiches entre le titre et la barre, rien ne se chevauche, cibles ≥ 44 px. Le panneau reste vérifié par l'ancien menu et quand le garage a échoué.
- [ ] **Step 2: `garage.cjs`.** Porte, « Amis », affiches au repos et noms mènent au mur ; « Amis » sort de la comparaison des panneaux de droite ; les affiches au repos ne chevauchent ni l'ordinateur ni l'enveloppe.
- [ ] **Step 3:** `impact.cjs` : ajouter `src/app/ride-wall.ts`, `src/composition/ride-wall.ts`, `src/domain/group/ride-{wall,actions}.ts`, `src/render/garage/{ride-poster,session-mounts,garage-camera}.ts` au bloc `calendar`. `npx vitest run tools/e2e` → vert.
- [ ] **Step 4: apparence** (skill `design-iteratif`) : captures au repos, face au mur (les quatre états des maquettes), 844 × 390 d'abord, puis 915 × 412, 1194 × 834, 1280 × 800 ; corriger jusqu'à liste vide ; envoyer avant et après à Tom.
- [ ] **Step 5: nouveauté.**

```ts
export default {
  kind: 'new',
  title: 'Les sorties au mur',
  text: 'Les prochaines sorties de groupe sont affichées au mur de ton garage : touche une affiche pour t’inscrire ou entrer dans la salle.',
  icon: 'people',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
```

- [ ] **Step 6:** `npx vitest run && npx tsc --noEmit && npm run lint && npm run build && npm run budget` → vert. Images par seconde et appels de dessin du garage, avant et après (skill `scenes-animees`).
- [ ] **Step 7:** commit, push, pull request vers `main` ; suivre la CI sur les cinq appareils et corriger tout rouge.
