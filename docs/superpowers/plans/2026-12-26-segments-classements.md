# Segments, classements et maillots : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**But :** des segments chronométrés sur les parcours, un record du jour et un record général par segment, des écarts en
direct désignés par le nom des détenteurs, deux maillots et un Hall of fame.

**Architecture :** la page chronomètre (règles pures dans `src/domain/segments/`), le Worker vérifie, garde dans D1 et
classe, la salle temps réel dit à tous qui porte un maillot. Tout ce qui n'est pas indispensable au lancement est chargé
à part.

**Outils :** TypeScript, Three.js (`three/webgpu`), Cloudflare Worker + D1 + Durable Object, Vitest, Playwright.

**Spec :** [2026-12-26-segments-classements-design.md](../specs/2026-12-26-segments-classements-design.md). À lire avant de
commencer, avec `CLAUDE.md` et `docs/architecture.md`.

## Contraintes globales

- Couches `shared < domain < infra < app < ui, render` ; `server` à part. Rien dans `main.ts` ; branchement dans
  `src/composition/`. Une classe, une responsabilité ; horloge, stockage et réseau injectés ; un test à côté.
- Budget de lancement presque au plafond : `src/composition/segments.ts` reste minuscule et importe `segments-kit.ts` à la
  demande (modèle : `ride-log.ts` / `ride-log-kit.ts`).
- Textes en français, ceux de la spec : « Départ dans 150 m », « C’est parti ! », « Arrivée dans 400 m », « Toi »,
  « Premier temps à poser », « −4 s » (vrai signe moins) / « +12 s ».
- Ni poids ni puissance d'un autre coureur à l'écran.
- HUD : rien sous 12 px réels sur téléphone, rien à toucher en plein effort.
- Apparence (arches, maillots, Hall of fame) : skill `design-iteratif`.
- **Un lot = une pull request**, ouverte dès le push, avec son entrée dans `src/domain/whatsnew/catalog/` (la date du
  jour) et son scénario e2e. Les e2e tournent sur la CI, jamais en local. La fusion est à Tom ; chaque lot part de `main`
  après la fusion du précédent.
- Avant chaque commit : `npx vitest run <fichiers touchés>`, `npm run typecheck`, `npm run lint`. Avant chaque PR :
  `npm test`, `npm run build && npm run budget`.

## Points de vigilance

1. **Changer de route au carrefour juste avant un segment** : l'annonce disparaît, aucun chrono fantôme (tâche 3).
2. **Arriver au milieu d'un segment** (coureur rejoint, recalage) : aucun départ, aucun temps (tâche 3).
3. **Tours du vélodrome** : l'arrivée et le départ tombent au même pas ; aucun tour perdu (tâche 3).
4. **Efforts gardés hors ligne puis changement de compte** : jamais envoyés sous l'autre nom (tâche 9).
5. **Un coureur qui a vingt temps sur un segment** : un seul rang, à égalité le premier arrivé (tâche 7).

---

# Lot 1 : segments, chrono, annonce, arches

### Task 1 : le catalogue des segments

**Fichiers :** créer `src/domain/segments/catalog.ts`, `catalog.test.ts`. 

**Produit :**

```ts
export type SegmentKind = 'climb' | 'sprint';
export type SegmentArea = 'erables' | 'arc-en-ciel' | 'alpe' | 'tremblant' | 'montreal';
/** Un tronçon de route, en abscisses `s` depuis son nœud de départ. */
export interface SegmentLeg { edgeId: string; forward: boolean; from: number; to: number }
export interface Segment { id: string; name: string; kind: SegmentKind; area: SegmentArea; legs: readonly SegmentLeg[] }
export const SEGMENTS: readonly Segment[];
export function segmentById(id: string): Segment | undefined;
export function segmentLengthM(s: Segment): number;
export function segmentGainM(s: Segment): number; // altitude d'arrivée − de départ, via WORLDS
export function segmentGradePct(s: Segment): number;
```

Identifiants (tous `forward: true`) : `alpe-dhuez`, `col`, `spirale`, `camillien`, `collines`, `mur`, `polytechnique`,
`pagnuelo`, `duplessis`, `sprint-vallee`, `sprint-pres`, `sprint-canal`, `sprint-saint-jovite`, `tour-velodrome`,
`sprint-pagnuelo` (`montreal-pagnuelo` 20 → 320), `sprint-crete`. Routes et abscisses : tableau de la spec.
`tour-velodrome` a deux tronçons entiers, `velodrome-piste-2` puis `velodrome-piste-1`.

- [ ] Écrire le test :

```ts
it('fige longueurs et dénivelés : une route qui change impose un nouvel identifiant', () => {
  const measured = Object.fromEntries(SEGMENTS.map((s) => [s.id, [Math.round(segmentLengthM(s)), Math.round(segmentGainM(s))]]));
  expect(measured).toMatchObject({
    'alpe-dhuez': [13270, 1115], col: [6190, 354], spirale: [3120, 193], camillien: [1580, 124], collines: [1450, 91],
    mur: [1300, 94], polytechnique: [650, 39], pagnuelo: [490, 40], duplessis: [380, 31], 'tour-velodrome': [503, 0],
  });
  expect(SEGMENTS).toHaveLength(16);
});
it('les sprints sont plats, les montées montent', () => {
  for (const s of SEGMENTS) expect(Math.abs(segmentGradePct(s)) < 1.5).toBe(s.kind === 'sprint');
});
it('deux segments ne se chevauchent jamais, et chaque tronçon tient dans sa route', () => { /* par paire, par edgeId */ });
```

- [ ] Le voir échouer (`npx vitest run src/domain/segments`), écrire le catalogue, le voir passer. Si un dénivelé mesuré
  diffère de 1 m par arrondi, corriger la valeur du test, pas le tronçon.
- [ ] Commit « Segments : le catalogue ».

### Task 2 : placer les segments sur le trajet

**Fichiers :** modifier `src/domain/sim/journey.ts` ; créer `src/domain/segments/placement.ts`, `placement.test.ts`.

**Produit :**

```ts
// Journey : les routes (validées puis prolongées) qui couvrent [fromM, fromM + horizonM].
legsAhead(fromM: number, horizonM: number): readonly Leg[];

export interface PlacedSegment { segment: Segment; startM: number; endM: number } // distances du trajet
export function placeSegments(legs: readonly Leg[], segments?: readonly Segment[]): PlacedSegment[]; // triés par startM
```

Un segment à plusieurs tronçons n'est placé que si les routes consécutives du trajet correspondent toutes.

- [ ] Tests (trajet réel sur `WORLDS`) :

```ts
it('place le sprint de la Vallée puis le Col sur le parcours du Col', () => {
  const j = new Journey(WORLDS, 'col');
  const placed = placeSegments(j.legsAhead(0, 9000));
  expect(placed.slice(0, 2).map((p) => [p.segment.id, Math.round(p.startM), Math.round(p.endM)]))
    .toEqual([['sprint-vallee', 1620, 1920], ['col', 2578, 8768]]);
});
it('place les tours du vélodrome bout à bout', () => {
  const laps = placeSegments(new Journey(WORLDS, 'velodrome').legsAhead(0, 1100)).filter((p) => p.segment.id === 'tour-velodrome');
  expect(laps.map((p) => Math.round(p.startM))).toEqual([0, 503]);
});
it('suit la route choisie au carrefour : en quittant le parcours, le segment d’après n’est plus là', () => { /* choose() une autre route à l'annonce, puis le segment du parcours est absent */ });
```

- [ ] Échec, implémentation, succès, commit « Segments : leur place sur le trajet ».

### Task 3 : le chrono

**Fichiers :** créer `src/domain/segments/timer.ts`, `timer.test.ts`.

**Produit :**

```ts
export const ANNOUNCE_M = 250;
export const splitStepM = (lengthM: number) => Math.max(10, lengthM / 200);
export const splitCount = (lengthM: number) => Math.ceil(lengthM / splitStepM(lengthM));
export interface SegmentEffort { segmentId: string; durationMs: number; splitsMs: number[]; avgPowerW: number }
export type CancelReason = 'off-route' | 'paused' | 'relocated' | 'stopped' | 'ineligible';
export type SegmentEvent =
  | { type: 'announce'; placed: PlacedSegment }
  | { type: 'start'; placed: PlacedSegment }
  | { type: 'finish'; placed: PlacedSegment; effort: SegmentEffort }
  | { type: 'cancelled'; segmentId: string; reason: CancelReason };
export interface TimerTick { distanceM: number; tMs: number; powerW: number; ahead: readonly PlacedSegment[]; eligible: boolean }
export class SegmentTimer {
  update(tick: TimerTick): SegmentEvent[];
  cancel(reason: CancelReason): SegmentEvent[]; // oublie aussi le pas précédent
  get running(): { placed: PlacedSegment; elapsedMs: number } | undefined;
  get announced(): PlacedSegment | undefined;
}
```

Règles : départ seulement si le pas précédent est avant `startM` et celui-ci à partir de `startM` ; instants des lignes et
des passages interpolés entre deux pas ; `splitsMs[i]` = temps à `min((i + 1) × pas, longueur)`, le dernier égal à
`durationMs`. `tMs` est le temps de la simulation (`snapshot.elapsedS × 1000`). Pas d'annonce d'un segment qui commence là
où finit celui en cours (tours du vélodrome).

- [ ] Tests (10 m/s, un pas par seconde, `distanceM = 95 + 10 t`, `placed` = `sprint-vallee` de 100 à 400) :
  `chronomètre entre les lignes en interpolant` → `durationMs === 30_000`, `splitsMs.length === 30`,
  `splitsMs[0] === 1000` ; `annonce à 250 m` ; `un départ manqué ne se rattrape pas` (premier pas à 150 m : aucun
  événement) ; `quitter la route annule` (`ahead: []` après l'annonce puis après le départ → `cancelled`,
  `off-route`) ; `inéligible : ni annonce ni chrono` ; `en cours puis inéligible` → `cancelled`, `ineligible` ;
  `tours enchaînés` (deux placements [0, 503] et [503, 1006] : au même `update`, `finish` puis `start`, sans
  `announce`).
- [ ] Échec, implémentation, succès, commit « Segments : le chrono ».

### Task 4 : brancher sur la sortie, couper l'aspiration

**Fichiers :** créer `src/app/segment-session.ts`, `segment-session.test.ts`, `src/composition/segments.ts`,
`segments-kit.ts` ; modifier `src/app/ride-session.ts` (+ test), `src/composition/ride.ts`, `index.ts` (après
`composeRideLog`), `wiring.ts`.

**Produit :**

```ts
// RideSessionDeps : nouvelle option. Vraie → aucune aspiration (draft 0), aide au suivi comprise.
solo?: () => boolean;

export interface SegmentSessionDeps { journey: Journey; eligible: () => boolean }
export class SegmentSession extends TypedEmitter<{ events: [SegmentEvent[]]; progress: [SegmentProgress | undefined] }> {
  tick(frame: { snapshot: RideSnapshot; powerW: number }): void;
  cancel(reason: CancelReason): void;
  get timing(): boolean;
}
export interface SegmentProgress { placed: PlacedSegment; phase: 'approach' | 'running'; toStartM: number; atM: number; toEndM: number; elapsedMs: number }
```

`eligible` = `!rideSession.paced && follow.state === undefined`. Événements de la sortie : `tick` → `tick`, `paused` →
`cancel('paused')`, `relocated` → `cancel('relocated')`, `stopped` → `cancel('stopped')`. `Wiring` reçoit
`segmentTiming: () => boolean` (faux tant que le kit n'est pas arrivé), que `composeRide` passe à `solo`.

- [ ] Test `ride-session.test.ts` : `sans aspiration pendant un segment` (un meneur à 3 m, `solo: () => true` →
  `session.draft === 0` et même vitesse que seul).
- [ ] Tests `segment-session.test.ts` avec un vrai `Journey(WORLDS, 'col')` : avancer de 1300 à 2000 m émet `announce`,
  `start`, `finish` pour `sprint-vallee` ; `eligible: () => false` n'émet rien.
- [ ] Échec, implémentation, succès, `npm run build && npm run budget`, commit « Segments : branchés sur la sortie ».

### Task 5 : arches et lignes

**Fichiers :** créer `src/render/world/segment-arches.ts`, `segment-arches.test.ts` ; modifier
`src/render/world/world.ts` (à côté de `buildArches`) et `src/render/ride-view.ts` (`setFigure` : cachées à pied).

**Produit :**

```ts
export interface SegmentMark { segmentId: string; at: 'start' | 'finish' | 'lap'; edgeId: string; s: number; forward: boolean; text: string }
export function segmentMarks(edges: ReadonlySet<string>): SegmentMark[]; // les segments du monde affiché
export function buildSegmentArches(layout: WorldLayout): THREE.Group;
```

Textes : `DÉPART · Le Mur · 1,3 km · 7,3 %`, `ARRIVÉE · Le Mur`, `TOUR · DÉPART / ARRIVÉE` (vélodrome, une seule arche).
Arche à pois rouges (montée) ou verte (sprint) ; damier sur l'arrivée ; ligne peinte au sol ; le texte ne se lit que du
côté d'où l'on arrive. Arches fixes dans le monde : visibles en groupe et en suivi.

- [ ] Test : `segmentMarks` donne pour `mur` `[start 590, finish 1890]` avec ces textes ; pour `tour-velodrome` une
  seule marque `lap` ; `buildSegmentArches` crée un enfant par marque du monde, aucun appel de dessin par image ajouté
  (géométries fusionnées par matière, comme les lieux).
- [ ] Échec, implémentation, succès.
- [ ] Itérer l'apparence (skill `design-iteratif`) : captures de près et à 200 m, comparées aux portes de séance, jusqu'à
  ne plus pouvoir les confondre. Commit « Segments : les arches ».

### Task 6 : annonce, chrono et résultat à l'écran

**Fichiers :** créer `src/ui/ride/segment-model.ts`, `segment-model.test.ts`, `segment-view.ts`, `segment.css` ; modifier
`src/ui/ride/hud.ts` (emplacement sous le bloc central, profil), `ride-map-model.ts` (+ test), `segments-kit.ts`.

**Produit :**

```ts
export function formatEffort(ms: number): string; // 38_400 → '38,4 s' ; 252_300 → '4:12,3'
export interface SegmentBanner { title: string; lines: string[]; tone: 'approach' | 'go' | 'running' | 'result' }
export function bannerFor(progress: SegmentProgress | undefined, result?: { segment: Segment; durationMs: number }): SegmentBanner | undefined;
export class SegmentView { constructor(host: HTMLElement); show(banner: SegmentBanner | undefined): void }
```

Annonce : titre `Le Mur · 1,3 km · 7,3 %`, ligne `Départ dans 150 m` (arrondi à 10 m). « C’est parti ! » 2 s. En cours :
temps et `Arrivée dans 400 m`. Résultat 6 s : le temps (au vélodrome, sur une seule ligne). Le profil du bas et la carte montrent départ et arrivée.

- [ ] Tests : les quatre tons avec ces textes exacts ; `bannerFor(undefined)` → `undefined` ; la carte reçoit deux repères
  quand un segment est sur la route.
- [ ] Échec, implémentation, succès, commit « Segments : à l'écran ».

### Task 7 : scénario, nouveauté, doc, PR du lot 1

**Fichiers :** créer `tools/e2e/scenarios/segments.cjs`, `docs/design/segments.md`, l'entrée de nouveauté
`…-segments-chrono.ts` ; modifier `tools/e2e/impact.cjs` (bloc `segments` : `src/domain/segments/**`,
`src/app/segment-*.ts`, `src/ui/ride/segment-*`, `src/composition/segments*.ts`,
`src/render/world/segment-arches.ts`), `tools/e2e/README.md`, `docs/design/hud.md`, `docs/design/motivation.md`.

- [ ] Scénario (modèle : `levelup.cjs`) : parcours Vélodrome, trainer simulé, deux tours ; contrôler le texte « Tour du
  vélodrome », le résultat au deuxième tour, aucune erreur de page, le bandeau dans l'écran sans recouvrir la puissance.
  Ajouter le scénario à `ALONE` (il suit l'horloge réelle).
- [ ] Entrée `new`, `featured`, icône `track` : « Des segments chronométrés » / « Les montées et les sprints ont leur arche
  de départ et d'arrivée : tu sais où donner tout, et en combien de temps tu l'as fait. »
- [ ] `npm test`, `npm run build && npm run budget`, push, PR, corriger la CI jusqu'au vert sur les cinq profils.

---

# Lot 2 : records, écarts en direct, top 5

### Task 8 : classements, écarts et vraisemblance (règles pures)

**Fichiers :** créer `src/domain/segments/boards.ts`, `gap.ts`, `upload.ts` et leurs tests.

**Produit :**

```ts
export const DAY_MS = 86_400_000;
export interface SegmentRecord { userId: string; name: string; durationMs: number; atMs: number; splitsMs?: number[] }
export interface SegmentBoard { segmentId: string; day: SegmentRecord[]; all: SegmentRecord[] } // 10 au plus
export function rankRecords(records: readonly SegmentRecord[], sinceMs: number, limit: number): SegmentRecord[];
export function rankOf(records: readonly SegmentRecord[], userId: string, durationMs: number): number; // 1 = premier

/** Secondes d'avance (< 0) ou de retard (> 0) sur la référence au même endroit, en ms. */
export function gapMs(ref: { splitsMs: number[] }, lengthM: number, atM: number, elapsedMs: number): number;
export function formatDelta(ms: number): string; // −4 s, +12 s, 0 s

export interface EffortUpload { id: string; segmentId: string; rideId?: string; durationMs: number; splitsMs: number[]; avgPowerW: number; massKg: number; ageMs: number }
export function checkEffort(raw: unknown): EffortUpload | undefined;
```

`checkEffort` refuse : segment inconnu ; `durationMs < longueur / 35 × 1000` ou plus de 6 h ; `splitsMs` pas de longueur
`splitCount`, non croissant, ou dernier ≠ `durationMs` ; masse hors 30 à 200 kg ; `ageMs` négatif ou plus de 30 jours ;
puissance par kilo au-delà de 25 (moins d'1 min), 12 (moins de 5 min), 8 (moins de 20 min), 7 (au-delà).

- [ ] Tests : `un seul rang par coureur, à égalité le premier arrivé` ; `la fenêtre du jour glisse sur 24 h`
  (`atMs = now − DAY_MS` exclu) ; `gapMs` avec des passages à 1 s par 10 m (`atM 150, elapsed 14_000 → −1000` ;
  avant 10 m, interpolé depuis 0) ; un test par refus de `checkEffort`.
- [ ] Échec, implémentation, succès, commit « Segments : classements et vraisemblance ».

### Task 9 : le serveur, l'envoi et la file hors ligne

**Fichiers :** créer `worker/migrations/0026_segment_efforts.sql` (numéro libre suivant au moment de coder),
`worker/segment-store.ts` + test, `src/server/segments.ts` + test, `src/infra/net/segments.ts` + test,
`src/infra/storage/segment-outbox.ts` + test ; modifier `worker/app.ts`, `src/server/memory-store.ts`,
`src/app/ride-keeper.ts` (`get rideId(): string | undefined`), `public/confidentialite.html`.

**Produit :**

```sql
CREATE TABLE IF NOT EXISTS segment_efforts (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id TEXT NOT NULL, segment_id TEXT NOT NULL, ride_id TEXT,
  at_ms INTEGER NOT NULL, duration_ms INTEGER NOT NULL, splits TEXT NOT NULL,
  avg_power_w INTEGER NOT NULL, mass_kg REAL NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS segment_efforts_best ON segment_efforts (segment_id, duration_ms);
CREATE INDEX IF NOT EXISTS segment_efforts_recent ON segment_efforts (at_ms);
```

```ts
export const SEGMENTS_PATH = '/api/segments';
export const EFFORTS_PATH = '/api/segments/efforts';
// GET ?ids=a : 50 au plus du jour, tous avec leurs passages (place en direct), et le premier de `all` ; sans ids : tous,
// 10 au plus, sans passages.
export interface SegmentsResponse { me: string; boards: SegmentBoard[] }
export interface EffortsResponse { accepted: { id: string; dayRank: number; allRank: number }[]; rejected: string[] }
export interface SegmentStore {
  put(userId: string, effort: EffortUpload, atMs: number): Promise<void>; // même (userId, id) : ignoré
  bests(segmentId: string, sinceMs: number, limit: number): Promise<SegmentRecord[]>; // meilleur par coureur, nom joint
  count(userId: string): Promise<number>;
}
export function createSegments(accounts: Accounts, store: SegmentStore, clock?: () => number): (req: Request) => Promise<Response | undefined>;
// infra
export function fetchBoards(ids?: string[]): Promise<SegmentsResponse | undefined>; // undefined : visiteur ou réseau
export class SegmentOutbox { constructor(store: KeyValueStore, clock?: () => number); add(userId: string, effort: Omit<EffortUpload, 'ageMs'>): void; flush(userId: string, send: (e: EffortUpload[]) => Promise<EffortsResponse | undefined>): Promise<EffortsResponse | undefined> }
```

Mêmes règles que `/api/rides` : 401 sans compte, 403 sans l'en-tête anti-CSRF, nom validé exigé ; 20 efforts au plus par
envoi, 20 000 par compte ; `atMs = horloge du serveur − ageMs`. La file garde 200 efforts, calcule `ageMs` à l'envoi et
jette ceux d'un autre compte.

- [ ] Tests du magasin (D1 simulé avec les vraies migrations, comme `ride-store.test.ts`, et mémoire) : meilleur par
  coureur ; fenêtre ; suppression du compte → efforts effacés.
- [ ] Tests du serveur : 401, 403, rejet d'un effort trop rapide, `atMs` daté par le serveur, rangs rendus.
- [ ] Tests de la file : `les efforts d'un autre compte ne partent pas` ; `hors ligne, ils restent et partent plus tard
  avec leur âge`.
- [ ] Échec, implémentation, succès, commit « Segments : records gardés avec le compte ».

### Task 10 : écarts avec les noms, top 5, rangs

**Fichiers :** modifier `segment-model.ts` (+ test), `segment-view.ts`, `segment.css`, `src/ui/ride/ride-panel.ts`,
`segments-kit.ts`, `wiring.ts` et `composition/account.ts` (`segmentsAccount(user)`, modèle : `rideLogAccount`) ; créer
`src/ui/ride/segment-board.ts`.

**Produit :**

```ts
export type RecordIcon = 'jersey-polka' | 'jersey-green' | 'cup';
export interface GapEntry { icons: RecordIcon[]; name: string; delta: string; tone: 'ahead' | 'behind' | 'even' }
export function gapEntries(segment: Segment, board: SegmentBoard, me: string, atM: number, elapsedMs: number): GapEntry[] | 'first';
export interface BoardRow { rank: number; name: string; delta: string; me: boolean }
// Place en direct (Tom, 2026-12-27) : rang = 1 + coureurs des 24 h passés plus tôt à `atM` (du général si les 24 h sont
// vides) ; sa ligne et ses voisins, avec l'écart au même endroit. Avant le premier passage : l'ordre des temps finaux.
export function liveRows(segment: Segment, records: readonly SegmentRecord[], me: string, atM: number, elapsedMs: number, size: 3 | 5): BoardRow[];
// Le bandeau du segment (encart de droite) porte ces lignes sous le chrono ; la liste des proches revient après.
```

Les références sont prises au départ et gardées jusqu'à l'arrivée. L'annonce gagne une ligne par record
(détenteur et temps) ; le résultat gagne le rang du jour et le rang général rendus par le serveur. Envoi à l'arrivée seulement si compte connecté, nom
validé et trainer réel (ou `__moulinetteSimulatedCounts` en développement) ; sinon le chrono s'affiche quand même.

- [ ] Tests de `gapEntries` : deux détenteurs → `[{icons:['jersey-polka'], name:'Marie C', delta:'−4 s', tone:'ahead'},
  {icons:['cup'], name:'Paul D', delta:'+12 s', tone:'behind'}]` ; même effort → une entrée aux deux icônes ; même
  coureur, deux efforts → deux entrées ; soi-même → `Toi` ; rien dans les 24 h → la coupe seule ; rien → `'first'`
  (affiche « Premier temps à poser »). `liveRows` : sa ligne toujours présente, rang qui change au passage d'un coureur.
- [ ] Échec, implémentation, succès.
- [ ] Scénario `segments` : serveur simulé par `page.route('**/api/segments**')` avec « Marie C » et « Paul D » ;
  contrôler les noms, les signes, le top à 5 lignes (3 sur téléphone), l'effort reçu par le faux serveur.
- [ ] Entrée de nouveauté `…-segments-records.ts` (« Bats le record du jour » / « Sur chaque segment, tu vois en direct
  ton avance sur le meilleur du jour et de toujours, avec leur nom. »), doc, PR, CI verte.

---

# Lot 3 : maillots

### Task 11 : les deux maillots

**Fichiers :** modifier `src/domain/progress/wardrobe/pieces.ts` (+ tests), `src/render/riders/suit-art.ts` ; créer
`src/domain/segments/jerseys.ts` + test.

**Produit :**

```ts
export type JerseyKind = 'polka' | 'green';
export function jerseyHolders(bests: readonly { segmentId: string; userId: string; durationMs: number; atMs: number }[]): Map<string, JerseyKind>; // vert avant pois
export const RECORD_PIECE: Record<JerseyKind, 'maillot-a-pois' | 'maillot-sprint'>;
export function withRecordJersey(outfit: Wardrobe['outfit'], kind: JerseyKind | undefined): Wardrobe['outfit'];
```

Les deux pièces sont connues de `pieceById` mais absentes de `PIECES` (jamais au vestiaire). Pois : blanc, pois
`0xe0182d`, dessin **partagé, sans le nom**, appliqué à tous les coureurs dessinés (modèles allégés compris). Sprint :
`0x15a04a` uni, sans écusson.

- [ ] Tests : vert devant pois ; chaque détenteur d'au moins un record ; `PIECES` ne contient aucune des deux ;
  `withRecordJersey(o, undefined) === o`.
- [ ] Échec, implémentation, succès ; itérer les dessins (`design-iteratif`) : de près, à 30 m et à 150 m, à côté du
  maillot vert et blanc de Marie. Commit.

### Task 12 : qui le porte, pour les autres et pour soi

**Fichiers :** modifier `src/server/room.ts` (+ `room-jerseys.test.ts`), `worker/world-room.ts`,
`worker/segment-store.ts`, `src/infra/net/group-protocol.ts` (+ test), `world-client.ts` (+ test),
`src/composition/wardrobe.ts`, `presence-kit.ts`, `segments-kit.ts`, `wiring.ts`.

**Produit :**

```ts
// RoomOptions
jerseys?: () => Promise<Map<string /* userId */, JerseyKind>>;
// client → salle
{ type: 'jerseysChanged' }
// salle → client
{ type: 'jerseys'; slots: Record<number, JerseyKind> }
// SegmentStore
dayBests(sinceMs: number): Promise<{ segmentId: string; userId: string; durationMs: number; atMs: number }[]>;
// SegmentsResponse gagne
jersey?: JerseyKind;
// Wiring
ownJersey: () => JerseyKind | undefined;
```

La salle relit D1 à une arrivée, sur `jerseysChanged` (5 s d'écart au moins) et toutes les 60 s tant qu'elle tourne ; elle
ne diffuse que les changements. `WorldClient` applique `withRecordJersey` à l'allure des autres : route, carte, garage en
héritent. Pour soi : `composeWardrobe` l'applique à la tenue du vélo (vue, portrait, garage), relu au lancement, au départ,
après un envoi et toutes les 10 min. Le résultat d'un segment annonce le maillot gagné.

- [ ] Tests salle : un arrivant reçoit `jerseys` ; un changement est diffusé une fois ; sans option, aucun message. Tests
  client : l'allure d'un porteur a `jersey: 'maillot-a-pois'`, et la sienne d'origine revient quand il le perd.
- [ ] Échec, implémentation, succès.
- [ ] Scénario `segments` : salle simulée qui envoie `jerseys`, contrôler par `__moulinetteOthers()`. Entrée
  `…-segments-maillots.ts`, doc, PR, CI verte.

---

# Lot 4 : Hall of fame

### Task 13 : l'écran

**Fichiers :** créer `src/ui/segments/hall-model.ts` + test, `hall-screen.ts`, `hall.css` ; modifier `index.html` (bouton
`#open-hall` dans les boutons de l'accueil, `<dialog id="hall">`), `segments-kit.ts`, `impact.cjs`,
`docs/design/segments.md`.

**Produit :**

```ts
export interface HallModel {
  wearers: { kind: JerseyKind; names: string[] }[];
  areas: { name: string; segments: { id: string; name: string; summary: string; dayRecord?: string }[] }[];
  detail?: { title: string; rows: { rank: number; name: string; time: string; date: string; me: boolean }[] };
}
export function hallModel(response: SegmentsResponse, selectedId?: string): HallModel;
```

Les porteurs se déduisent du premier de `day` de chaque classement (`jerseyHolders`, sans autre appel). Ouvert depuis
l'accueil, chargé à l'ouverture ; se ferme par la croix, Échap, ou un changement d'écran (départ au
pédalage). Top 10, un temps par coureur, ni poids ni puissance. Visiteur : « Connecte-toi avec Strava pour voir les
records. » Panne : un message et « Réessayer ». Aucun temps : « Premier temps à poser ».

- [ ] Tests du modèle : porteurs en tête ; 16 segments en 5 zones ; top 10 ; sa ligne marquée ; segment vide.
- [ ] Échec, implémentation, succès ; itérer l'écran (`design-iteratif`) sur les cinq tailles, cibles de 44 px.
- [ ] Scénario : ouvrir depuis l'accueil, choisir un segment, fermer ; visiteur ; rien qui dépasse. Entrée
  `…-hall-of-fame.ts` (« Le Hall of fame » / « Retrouve les meilleurs temps de chaque segment, et qui porte les maillots
  en ce moment. »), doc, PR, CI verte.
