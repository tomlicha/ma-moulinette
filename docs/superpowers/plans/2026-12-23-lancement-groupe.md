# Lancement de la séance de groupe : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** créer une séance au même endroit, attendre en s'échauffant, partir ensemble sans perdre ni son groupe ni son enregistrement.

**Architecture:** la salle gagne « partir maintenant » et l'invitation ; `GroupSession` connaît l'état « en attente » ; une nouvelle classe `GroupDeparture` fait la bascule à l'heure ; `RideSession` sait changer de rythme sans arrêter la sortie et tient une distance enregistrée qui ne recule pas.

**Tech Stack:** TypeScript, Vite, Vitest, Cloudflare Durable Object, scénarios Playwright (`tools/e2e`).

**Spec:** [docs/superpowers/specs/2026-12-23-lancement-groupe-design.md](../specs/2026-12-23-lancement-groupe-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; une classe par responsabilité, dépendances injectées, un test à côté ; le branchement va dans `src/composition/`.
- Budget de lancement de 165 Kio (`npm run budget`) : tout nouvel écran se charge à part (`import()`).
- Cinq profils : `npm run e2e -- online --profile all` (desktop, mac, pixel9, iphone13, ipad) ; iPhone 844 × 390 plein écran.
- `PROTOCOL_VERSION` passe de 3 à 4. Séance de groupe : vélo seulement, ERG exigé.
- Noms venus d'autres coureurs : `textContent`, jamais de HTML. Textes au tutoiement, sans jargon.
- Apparence : skill `design-iteratif` avant de montrer.
- Chaque commit finit par les lignes `Co-Authored-By` et `Claude-Session` de la session.

## Review Focus

1. Échauffement **arrêté** avant le départ : au départ, la distance enregistrée reprend de la dernière enregistrée, pas de 0 (tâche 3).
2. Nouvel horaire reçu avant que l'horloge commune soit réglée : pas de départ prématuré (tâche 2).
3. « Partir maintenant » touché deux fois, ou à moins de 10 s : ignoré (tâche 1).
4. Suivi d'un coureur encore actif à l'heure : il s'arrête avant la bascule (tâche 4).
5. Invitation pendant une séance ou dans un groupe : aucune interruption (tâche 5).

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/infra/net/{group-protocol,protocol,world-client}.ts` | messages `groupStartNow`, `groupTime`, `groupInvite` |
| `src/server/{groups,room}.ts` | nouvel horaire, invitations |
| `src/app/group-session.ts` | attente, nouvel horaire, invitation |
| `src/app/ride-session.ts`, `src/domain/sim/climb-counter.ts`, `src/domain/progress/ride-tally.ts`, `src/app/ride-keeper.ts` | enregistrement continu |
| `src/app/group-departure.ts` (nouveau) | la bascule à l'heure |
| `src/ui/online/departure-pill.ts` + `.css` (nouveaux), `online-panel.ts`, `online-model.ts` | pastille, décompte, invitation, salle d'attente, création |
| `src/composition/{online,ride,ride-log,ride-log-kit,workout,departure-kit,wiring}.ts`, `index.html` | branchement |

Avant la tâche 1 : `npm install`, puis `npm test` doit passer.

---

### Task 1 : Salle : partir maintenant et invitation

**Files:** Modify `src/infra/net/group-protocol.ts`, `src/infra/net/protocol.ts`, `src/infra/net/world-client.ts`, `src/server/groups.ts`, `src/server/room.ts`. Test `src/server/room-group.test.ts`, `src/infra/net/group-protocol.test.ts`.

**Interfaces — Produces:**
- `ClientGroupMessage` += `{ type: 'groupStartNow' }`
- `ServerGroupMessage` += `{ type: 'groupTime'; id: string; t0: number }` | `{ type: 'groupInvite'; id: string; name: string; workoutName: string; t0: number }` (`name` : le créateur)
- `export const START_NOW_IN_S = 10` ; `Groups.startNow(slot: number, nowMs: number): { id: string; t0: number } | undefined` (meneur seul ; `undefined` s'il reste 10 s ou moins ; rangé)
- `WorldClient.startGroupNow(): void`

- [ ] **Step 1 : tests qui échouent** (dans `room-group.test.ts`, avec son `setup()`)

```ts
const create = (send: (i: number, m: object) => void) =>
  send(0, { type: 'groupCreate', workout, courseId: 'col', startInS: 300, ftpW: 250, massKg: 75 });

it('« partir maintenant » : le meneur seul avance le départ à 10 s, une seule fois', () => {
  const { conns, send, advance, now } = setup();
  create(send);
  const id = conns[0]!.last('groupState')!.group.id as string;
  send(1, { type: 'groupJoin', id });
  send(1, { type: 'groupStartNow' });
  expect(conns[1]!.count('groupTime')).toBe(0);
  send(0, { type: 'groupStartNow' });
  const t0 = now() + 10_000;
  expect(conns[0]!.last('groupTime')).toEqual({ type: 'groupTime', id, t0 });
  expect(conns[1]!.last('groupTime')).toEqual({ type: 'groupTime', id, t0 });
  advance(1000);
  send(0, { type: 'groupStartNow' });
  expect(conns[0]!.count('groupTime')).toBe(1);
});

it('invite les coureurs connectés qui ont ajouté le créateur en ami, et eux seuls', () => {
  const { conns, send, now } = setup();
  send(1, { type: 'friends', ids: ['u0'] }); // Léa a ajouté Tom
  send(0, { type: 'friends', ids: ['u2'] }); // Tom a ajouté Émile : ne suffit pas
  create(send);
  expect(conns[1]!.last('groupInvite')).toMatchObject({ name: 'Tom', workoutName: 'Sweet spot', t0: now() + 300_000 });
  expect(conns[2]!.count('groupInvite')).toBe(0);
  expect(conns[0]!.count('groupInvite')).toBe(0);
});
```

Dans `group-protocol.test.ts` : `parseClientMessage('{"type":"groupStartNow"}')` rend `{ type: 'groupStartNow' }` ; `parseServerMessage` relit `groupTime` et `groupInvite`, et rend `undefined` si `t0` n'est pas un nombre fini.

- [ ] **Step 2 :** `npx vitest run src/server/room-group.test.ts src/infra/net/group-protocol.test.ts` → FAIL.
- [ ] **Step 3 :** écrire les signatures ci-dessus ; dans `Room`, après une création réussie, envoyer `groupInvite` à chaque autre membre connecté dont `friendsOf` contient le compte du créateur et qui n'est dans aucun groupe. `PROTOCOL_VERSION = 4` avec sa ligne de commentaire.
- [ ] **Step 4 :** même commande → PASS.
- [ ] **Step 5 :** commit « Groupe : partir maintenant et invitation des amis (protocole 4) ».

### Task 2 : `GroupSession` : attente, nouvel horaire, invitation

**Files:** Modify `src/app/group-session.ts`, `src/ui/online/online-model.ts`. Test `src/app/group-session.test.ts`.

**Interfaces — Consumes:** tâche 1. **Produces:**
- `GroupWorld.startGroupNow(): void`
- `get pending(): boolean` (dans un groupe, pas encore parti) ; `startNow(): void` (seulement `pending && isLeader`)
- événement `invite: [{ id: string; name: string; workoutName: string; t0: number }]`, une fois par `id`, jamais quand on est dans un groupe
- `GroupLeaveReason` : `'busy'` disparaît, `'run'` apparaît (dans `OURS`) ; `leftText('run') === 'Départ manqué : une course à pied était en cours.'`

- [ ] **Step 1 : tests qui échouent** (ajouter `startGroupNow: vi.fn()` au faux monde)

```ts
it('un nouvel horaire reprogramme le départ', () => {
  const { session, advance, answerPing, state, now } = setup();
  const go = vi.fn();
  session.on('go', go);
  session.handle({ type: 'groupState', group: state() });
  answerPing();
  expect(session.pending).toBe(true);
  session.handle({ type: 'groupTime', id: 'g1', t0: now() + 10_000 });
  advance(10_500);
  expect(go).toHaveBeenCalledTimes(1);
  expect(session.pending).toBe(false);
});

it('un nouvel horaire reçu avant l’horloge commune ne fait pas partir', () => {
  const { session, state, now } = setup();
  const go = vi.fn();
  session.on('go', go);
  session.handle({ type: 'groupState', group: state() });
  session.handle({ type: 'groupTime', id: 'g1', t0: now() - 1 });
  expect(go).not.toHaveBeenCalled();
});

it('startNow : le meneur seul, avant le départ', () => {
  const guest = setup(0, 2);
  guest.session.handle({ type: 'groupState', group: guest.state() });
  guest.session.startNow();
  expect(guest.world.startGroupNow).not.toHaveBeenCalled();
  const lead = setup(0, 1);
  lead.session.handle({ type: 'groupState', group: lead.state() });
  lead.session.startNow();
  expect(lead.world.startGroupNow).toHaveBeenCalledTimes(1);
});

it('invitation : une fois par groupe, jamais quand on est déjà dans un groupe', () => {
  const { session, state } = setup();
  const invite = vi.fn();
  session.on('invite', invite);
  const msg = { type: 'groupInvite', id: 'g7', name: 'Léa', workoutName: 'Sweet spot', t0: 5 } as const;
  session.handle(msg);
  session.handle(msg);
  expect(invite).toHaveBeenCalledTimes(1);
  session.handle({ type: 'groupState', group: state() });
  session.handle({ ...msg, id: 'g8' });
  expect(invite).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 2 :** `npx vitest run src/app/group-session.test.ts` → FAIL.
- [ ] **Step 3 :** `groupTime` remplace `t0` et émet `changed` ; il n'appelle `schedule()` que si `synced` ou si un départ est déjà programmé.
- [ ] **Step 4 :** → PASS. **Step 5 :** commit « GroupSession : attente, nouvel horaire, invitation ».

### Task 3 : Une distance enregistrée qui ne recule pas

**Files:** Modify `src/app/ride-session.ts`, `src/domain/sim/climb-counter.ts`, `src/domain/progress/ride-tally.ts`, `src/app/ride-keeper.ts`, `src/composition/{ride,ride-log,ride-log-kit}.ts`. Test les `.test.ts` voisins.

**Interfaces — Produces:**
- `RideFrame.recordedM: number` (base + `snapshot.distanceM`)
- `RideSession.start(massKg, courseId, behind?, pacing?, fromRecordedM = 0): void`
- `RideSession.switchToGroup(courseId: string, pacing: RidePacing): void` (sortie en cours et libre ; sinon sans effet) ; événement `relocated: []`
- `ClimbCounter.jump(): void` (oublie la dernière altitude, garde le total)
- `RideTally.relocated(): void`, `RideKeeper.relocated(): void` (la seconde suivante ne compte pas de dénivelé ; les routes du nouveau trajet se comptent depuis la première)

- [ ] **Step 1 : tests qui échouent**

```ts
// ride-session.test.ts
const pacing = { rider: DEFAULT_RIDER, advance: () => 0 };

it('bascule dans le groupe : le trajet repart de 0, la distance enregistrée continue', () => {
  const { session, readings } = setup();
  const frames: RideFrame[] = [];
  const moved = vi.fn();
  session.on('tick', (f) => frames.push(f));
  session.on('relocated', moved);
  session.start(72, COURSE);
  for (let i = 0; i < 20; i++) {
    readings.record({ powerW: 250, cadenceRpm: 90 });
    vi.advanceTimersByTime(500);
  }
  const before = frames.at(-1)!.recordedM;
  expect(before).toBeGreaterThan(20);
  session.switchToGroup(COURSE, pacing);
  vi.advanceTimersByTime(100);
  expect(moved).toHaveBeenCalledTimes(1);
  expect(session.paced).toBe(true);
  expect(frames.at(-1)!.snapshot.distanceM).toBe(0);
  expect(frames.at(-1)!.recordedM).toBeCloseTo(before, 0);
});

it('départ sans sortie en cours : reprend la distance déjà enregistrée', () => {
  const { session } = setup();
  const frames: RideFrame[] = [];
  session.on('tick', (f) => frames.push(f));
  session.start(72, COURSE, undefined, pacing, 3200);
  vi.advanceTimersByTime(100);
  expect(frames.at(-1)!.recordedM).toBe(3200);
});
```

```ts
// ride-tally.test.ts
it('trajet déplacé : pas de dénivelé ajouté, les routes du nouveau trajet comptent', () => {
  const t = tally();
  ride(t, 0, 10, { roads: () => ['>a'] });
  t.relocated();
  ride(t, 10, 10, { altitudeM: 400, roads: () => ['>b'] });
  expect(t.entry(0)).toMatchObject({ climbM: 0, distanceM: 190, roads: ['>a', '>b'] });
});
```

- [ ] **Step 2 :** `npx vitest run src/app/ride-session.test.ts src/domain/progress/ride-tally.test.ts` → FAIL.
- [ ] **Step 3 :** écrire les signatures. `switchToGroup` : garde `recordedM` comme base, `journey.setCourse(courseId)`, nouveau `Ride(journey, pacing.rider)`, `climb.jump()`, `grade.reset()`.
- [ ] **Step 4 :** brancher : `exporter.onRide({ ...s, distanceM: recordedM })` (`ride.ts`) ; le carnet reçoit `distanceM: frame.recordedM` et garde `riddenRoads(s.distanceM)` (`ride-log-kit.ts`) ; sur `relocated`, `keeper.relocated()` (`ride-log.ts`), `w.syncViewWorld()` et `rideViews.view?.snapCamera()` (`ride.ts`).
- [ ] **Step 5 :** `npm test && npm run typecheck` → PASS. Commit « Sortie : changer de rythme sans arrêter ni faire reculer l'enregistrement ».

### Task 4 : La bascule à l'heure, et le groupe gardé pendant l'attente

**Files:** Create `src/app/group-departure.ts`, `src/app/group-departure.test.ts`. Modify `src/composition/{online,ride,workout,departure-kit,wiring}.ts`.

**Interfaces — Consumes:** `GroupSession.pending`, `RideSession.switchToGroup` / `start`. **Produces:**

```ts
export interface GroupDepartureDeps {
  trainerConnected(): boolean;
  runActive(): boolean;
  workout: Pick<WorkoutSession, 'running' | 'workout' | 'stop' | 'select' | 'start'>;
  ride: Pick<RideSession, 'active' | 'start' | 'switchToGroup'>;
  stopFollowing(): void;
  massKg(): number;
  /** Distance déjà enregistrée d'une sortie arrêtée et pas encore partie, en m. */
  carriedM(): number;
  pace(plan: GroupPlan): RidePacing;
  elapsedS(): number;
  /** Ferme le panneau, ouvre la Sortie, pose les choix de route du groupe. */
  enterRide(): void;
}
export class GroupDeparture {
  get departing(): boolean; // vrai pendant depart() : les arrêts qu'il provoque ne font pas quitter le groupe
  depart(plan: GroupPlan): { ok: true; before: Workout | undefined } | { ok: false; reason: 'missed' | 'run' };
}
```

`before` : la séance choisie avant le départ (une séance solo en cours comprise), à remettre après le groupe.

- [ ] **Step 1 : tests qui échouent.** `setup(over)` construit des faux `vi.fn()` qui notent leur nom dans un tableau `calls` ; `plan` est un `GroupPlan` sur `courseId: 'col'`.

| Test | Situation | Attendu |
|---|---|---|
| `bascule une sortie libre` | `ride.active: true` | `calls` = `stopFollowing, select, enterRide, switchToGroup('col', …), workout.start` ; `ride.start` non appelé |
| `arrête d'abord une séance solo` | `workout.running: true` | `workout.stop('départ du groupe')` avant `select` ; `departing` vrai pendant ce `stop`, faux après |
| `part avec la distance déjà enregistrée` | `ride.active: false`, `carriedM: 3200`, `massKg: 72` | `ride.start(72, 'col', undefined, pacing, 3200)` |
| `sans trainer : manqué, rien ne bouge` | `trainerConnected: false` | `{ ok: false, reason: 'missed' }`, `calls` vide |
| `course à pied en cours` | `runActive: true` | `{ ok: false, reason: 'run' }`, `calls` vide |

- [ ] **Step 2 :** `npx vitest run src/app/group-departure.test.ts` → FAIL. **Step 3 :** écrire la classe. **Step 4 :** → PASS.
- [ ] **Step 5 : brancher.**
  - `online.ts` : `go` appelle `depart` ; en échec `groups.leave(reason)`. `workoutSession.on('ended')` et `rideSession.on('stopped')` ne quittent le groupe que si `groups.running && !departure.departing`. `carriedM` = dernier `distanceM` de `w.exporter.current()?.samples`, sinon 0.
  - `workout.ts` : `workoutBlocked: () => w.group?.pending === true || workoutStartBlock() !== undefined` (en attente, le coup de pédale et « Rouler » lancent une sortie libre).
  - `ride.ts` : `w.rideCourseId = () => (w.group?.pending ? w.group.group!.courseId : w.home.selectedCourseId())`, utilisé par `startRide` ; `departure-kit.ts` l'utilise dans `hurryWorld`. Déclarer `rideCourseId(): string` dans `wiring.ts`.
- [ ] **Step 6 :** `npm test && npm run typecheck && npm run lint` → PASS. Commit « Groupe : on s'échauffe en attendant, et la sortie bascule à l'heure ».

### Task 5 : Salle d'attente, pastille, décompte, invitation

**Files:** Create `src/ui/online/departure-pill.ts`, `departure-pill.css`. Modify `online-panel.ts`, `online-model.ts`, `online.css`, `src/composition/online.ts`, `index.html` (le `<dialog id="online-panel">` sort de la section `accueil`, pour s'ouvrir aussi depuis la Sortie). Test `online-model.test.ts`.

**Interfaces — Produces:**
- `pillText(waitMs: number, count: number): string` ; `finalCount(waitMs: number): number | undefined` ; `inviteText(name: string): string` ; `inviteAllowed(s: { inGroup: boolean; workoutRunning: boolean }): boolean`
- `setupDeparturePill(host: HTMLElement, actions: { open(): void; join(id: string): void }, env: { serverNow(): number }): { setGroup(g: { t0: number; count: number } | undefined): void; invite(i: { id: string; name: string }): void }` — chargé par `import()` au premier groupe ou à la première invitation
- `OnlineActions` += `warmUp(): void`, `startNow(): void`
- `OnlinePanel.setGroup(g, live?: { riding: ReadonlySet<number>; leading: boolean })`
- `OnlinePanel.setBlock(b: { rider?: string; group?: string; started?: string })` : `rider` pour rejoindre un coureur ; `group` pour créer ou rejoindre un groupe pas encore parti ; `started` pour un groupe déjà parti

- [ ] **Step 1 : tests qui échouent**

```ts
it('pastille et décompte final', () => {
  expect(pillText(185_000, 3)).toBe('Départ 3:05 · 3 coureurs');
  expect(finalCount(10_001)).toBeUndefined();
  expect(finalCount(10_000)).toBe(10);
  expect(finalCount(400)).toBe(1);
  expect(finalCount(0)).toBeUndefined();
});

it('invitation : jamais pendant une séance ni dans un groupe', () => {
  expect(inviteText('Léa')).toBe('Léa ouvre une séance');
  expect(inviteAllowed({ inGroup: false, workoutRunning: false })).toBe(true);
  expect(inviteAllowed({ inGroup: true, workoutRunning: false })).toBe(false);
  expect(inviteAllowed({ inGroup: false, workoutRunning: true })).toBe(false);
});
```

- [ ] **Step 2 :** `npx vitest run src/ui/online` → FAIL. **Step 3 :** écrire les fonctions → PASS.
- [ ] **Step 4 : vues.**
  - Salle d'attente : profil (exporter `profileSvg` de `home-workouts-view.ts`, avec `workoutCard(…)`), durée (`durationText`), membres avec « pédale » (`data-o="lobby-members"`), bouton « S'échauffer » (`data-o="warmup"`, caché si une sortie est en cours), bouton « Partir maintenant » (`data-o="now"`, caché sauf meneur avec plus de 10 s).
  - Pastille `#group-pill` (bouton, accueil et Sortie, groupe en attente seulement) et grand décompte `#group-countdown` (`finalCount`) ; invitation `#group-invite` avec « Rejoindre », retirée après 20 s.
- [ ] **Step 5 : brancher.** `warmUp` : ferme le panneau, `router.go('sortie')`, `autoStart.disarm()`, `rideSession.start(massKg, rideCourseId())` (jamais `startRide`, qui peut lancer une course). « pédale » = `w.world.riders()` qui roulent, plus soi si `rideSession.active`. `started` = « Une sortie est en cours : termine-la avant de rejoindre quelqu’un. » ; `group` ne dépend plus que du trainer.
- [ ] **Step 6 :** `npm test && npm run typecheck && npm run lint && npm run budget` → PASS. Captures iPhone 844 × 390 et ordinateur, itérer (`design-iteratif`). Commit « Salle d'attente, pastille de départ, invitation ».

### Task 6 : Créer au même endroit

**Files:** Modify `online-panel.ts`, `online.css`, `src/composition/{online,workout,wiring}.ts`.

**Interfaces — Produces:**
- `CreatePlan = { workouts: { value: string; label: string }[]; courses: { id: string; name: string }[]; workoutValue: string; courseId: string }`
- `OnlineActions.createGroup(startInS: number, workoutValue: string, courseId: string): void`
- `Wiring.catalog: WorkoutCatalog`

- [ ] **Step 1 :** dans `tools/e2e/scenarios/online.cjs`, à l'étape « créer » : choisir dans `[data-o="workout"]` la valeur `sample:sweet-spot` et dans `[data-o="course"]` `col` sans toucher à l'accueil ; attendre `groupCreate` avec cette séance et ce parcours. `npm run e2e -- online` → FAIL.
- [ ] **Step 2 :** deux listes (`data-o="workout"`, `data-o="course"`) à la place de la ligne `plan` ; préremplies avec le choix de l'accueil tant qu'on ne les a pas touchées. `workouts` = `w.catalog.choices('ride')` (mes séances puis modèles) ; `courses` = `w.journey.network.courses` ; sans séance choisie à l'accueil, la première de la liste. Les changer ne change pas l'accueil.
- [ ] **Step 3 :** `npm run e2e -- online` → PASS. Commit « Groupe : la séance et le parcours se choisissent dans le panneau ».

### Task 7 : Bout en bout, nouveautés, documentation

**Files:** Modify `tools/e2e/scenarios/online.cjs`, `tools/e2e/impact.cjs` (ajouter `group-departure` aux blocs `group` et `online`), `docs/design/groupe.md`, `public/llms.txt` seulement s'il décrit la séance de groupe. Create `src/domain/whatsnew/catalog/2026-12-23-echauffement-groupe.ts`, `…-invitation-seance.ts`.

- [ ] **Step 1 : étendre le scénario.** La salle simulée crée le groupe à `t0 = maintenant + 60 s`, répond à `groupStartNow` par `groupTime` (+10 s), et envoie `groupInvite` à la réception de `friends` non vide. Étapes, avec leur attendu : invitation visible (`#group-invite` contient « ouvre une séance ») ; salle d'attente avec « Partir maintenant » ; « S'échauffer » → `#sortie`, `#group-pill` « Départ 0:… · 2 coureurs » ; toucher la pastille ouvre le panneau sur `#sortie` ; « Partir maintenant » → `#group-countdown` visible ; au départ, pastille « Séance de groupe · 2 coureurs » et aucun message « Départ manqué ».
- [ ] **Step 2 :** `npm run e2e -- online --profile all` et `npm run e2e -- group route --profile all` → PASS. Regarder les captures `.e2e/online-*.png`.
- [ ] **Step 3 : nouveautés** (`satisfies CatalogEntry`) :
  - `improved`, « S’échauffer avant le départ », « En attendant une séance de groupe, roule pour t’échauffer : elle démarre toute seule à l’heure. »
  - `new`, « Une séance s’ouvre ? Tu le sais », « Quand un coureur que tu as ajouté en ami crée une séance, tu peux la rejoindre d’un toucher. »
  - `npx vitest run src/domain/whatsnew` → PASS.
- [ ] **Step 4 :** `groupe.md` : section « Lancement » (attente, échauffement, bascule, partir maintenant, invitation, protocole 4). `npm test && npm run build && npm run budget` → PASS. Commit « Lancement de groupe : scénario, nouveautés, doc ».
