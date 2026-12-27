# Balade de groupe : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une sortie libre à plusieurs lancée par un rendez-vous : chacun roule à sa vraie physique, ceux de derrière sont aidés.

**Architecture:** La balade est un groupe ordinaire dont la « séance » est un seul bloc libre marqué `freeRide` : rendez-vous, salle, base et salle d'attente la portent sans migration. Au départ, la sortie repart sur le parcours **sans rythme imposé** ; chacun annonce sa distance, et un multiplicateur de puissance, calculé chez soi, aide ceux qui sont derrière.

**Tech Stack:** TypeScript, Vitest, Durable Object Cloudflare, Playwright (CI seulement).

**Spec:** [2026-12-26-balade-de-groupe-design.md](../specs/2026-12-26-balade-de-groupe-design.md)

**Précisions sur la spec :** pas de migration de la table `events` (le marqueur voyage dans la séance) ; l'application pas à jour est écartée par la version de protocole (6 → 7).

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; un test à côté de chaque classe.
- Élastique : rien jusqu'à **30 m** de retard, **+50 %** à **100 m** et au-delà, linéaire entre les deux ; à deux, plus d'aide au-delà de **150 m** ; devant, ni frein ni bonus.
- Durées : **30 min, 1 h, 1 h 30, 2 h**. Nom : « Balade libre ».
- Distance annoncée au plus **1 fois par seconde** ; oubliée après **10 s** de silence.
- Les watts affichés et enregistrés restent les vrais ; la distance enregistrée ne compte que ce qu'on a roulé.
- **Budget JS au lancement : 168 Kio (167,8 aujourd'hui).** Tout ce qui peut l'être va dans `composition/group-ride-kit.ts` ou `online-kit.ts` (chargés à la demande). Au-delà : déplacer en chargement à la demande ; si cela ne suffit pas, **s'arrêter et demander à Tom**.

## Review Focus

1. Trainer perdu en pleine balade : plus d'annonces ; les autres l'oublient après 10 s, il n'ancre personne.
2. Arrivée en retard sans distance reçue en 3 s : on part de zéro, sans rester bloqué.
3. Coureur parti ou revenu sous un autre numéro : son ancienne distance ne compte plus.
4. Quatre coureurs coupés en deux et deux : la paire de derrière n'est pas aidée (conséquence de « la plus en arrière des deux du milieu ») ; un test le fixe.
5. Échauffement en cours à l'heure du départ : on repart de la ligne, la distance enregistrée continue.

---

### Task 1: La balade et son élastique (règles pures)

**Files:**
- Modify: `src/domain/workout/model.ts` (`Workout.freeRide?: true`), `src/domain/workout/wire.ts`
- Create: `src/domain/group/balade.ts`, `src/domain/group/elastic.ts`
- Test: `wire.test.ts`, `balade.test.ts`, `elastic.test.ts`

**Interfaces — Produces:**
```ts
// balade.ts
export const BALADE_DURATIONS_S = [1800, 3600, 5400, 7200] as const;
export const baladeValue = (durationS: number) => `balade:${durationS}`;
export function baladeFromValue(value: string): Workout | undefined; // seulement les durées ci-dessus
export function baladeWorkout(durationS: number): Workout; // « Balade libre », un bloc { kind: 'free', target: { kind: 'free' } }, freeRide: true
// elastic.ts
export const HELP_FROM_M = 30, HELP_FULL_M = 100, HELP_MAX = 0.5, PAIR_LOST_M = 150;
export interface Mate { distanceM: number; pedalling: boolean }
export function anchorM(self: Mate, others: readonly Mate[]): number | undefined;
export function helpFor(selfM: number, anchor: number | undefined, pair: boolean): number; // 0 à HELP_MAX
```
`anchorM` : distances de ceux qui pédalent, soi compris ; moins de deux → `undefined` ; deux → la plus grande ; trois et plus → tri croissant, rang `floor((n - 1) / 2)`. `pair` : le groupe compte deux membres.

- [ ] **Step 1: tests qui échouent**
```ts
// wire.test.ts
expect(readWireWorkout(baladeWorkout(3600))?.freeRide).toBe(true);
expect(readWireWorkout({ ...seanceDeDeuxBlocs, freeRide: true })?.freeRide).toBeUndefined(); // marque refusée hors bloc libre unique
// balade.test.ts
expect(baladeFromValue('balade:3600')).toEqual(baladeWorkout(3600));
expect(baladeFromValue('balade:12')).toBeUndefined();
// elastic.test.ts   (p = pédale)
expect(anchorM(p(0), [p(100), p(900)])).toBe(100);          // l'échappé ne tracte pas
expect(anchorM(p(0), [p(200)])).toBe(200);
expect(anchorM(p(0), [arret(500), arret(900)])).toBeUndefined();
expect(anchorM(p(0), [p(5), p(300), p(310)])).toBe(5);      // deux et deux : la paire de derrière n'est pas aidée
expect(helpFor(0, 30, false)).toBe(0);
expect(helpFor(0, 65, false)).toBeCloseTo(0.25);
expect(helpFor(0, 400, false)).toBe(0.5);
expect(helpFor(0, 151, true)).toBe(0);
expect(helpFor(100, 0, false)).toBe(0);                      // devant : rien
```
Et un test de physique dans `elastic.test.ts` : deux coureurs de 78 kg à 210 W et 140 W sur 6 %, simulés 20 min avec `Ride` et l'aide ; l'écart final est entre 90 et 110 m. Avec 175 W contre 210 W : entre 45 et 70 m.
- [ ] **Step 2:** `npx vitest run src/domain/group src/domain/workout/wire.test.ts` → FAIL (modules absents).
- [ ] **Step 3:** écrire les trois modules.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** commit `feat(groupe): la balade et son élastique`.

### Task 2: La salle et le protocole

**Files:**
- Modify: `src/infra/net/group-protocol.ts`, `src/infra/net/protocol.ts` (`PROTOCOL_VERSION = 7`), `src/infra/net/world-client.ts`, `src/server/groups.ts`, `src/server/room.ts`
- Test: `group-protocol` (voisin), `src/server/groups.test.ts`, `src/server/room-group.test.ts`, `src/server/events.test.ts`, `world-client` (voisin)

**Interfaces — Produces:**
```ts
// client → salle
{ type: 'groupDistance'; distanceM: number; pedalling: boolean }   // 0 ≤ distanceM ≤ 1_000_000
// salle → les autres membres
{ type: 'groupDistance'; slot: number; distanceM: number; pedalling: boolean }
interface GroupSummary { freeRide?: true }
WorldClient.sayDistance(distanceM: number, pedalling: boolean): void
Groups.isFreeRide(slot: number): boolean
```

- [ ] **Step 1: tests qui échouent** : lecture des deux messages (refusés si distance négative, non finie ou `pedalling` non booléen) ; en balade, la salle redit la distance aux autres et pas à l'envoyeur ; hors balade ou hors groupe, rien ; `summaries()` porte `freeRide` pour une balade ; `POST /api/events` accepte `baladeWorkout(3600)` et la liste le rend avec `freeRide`.
- [ ] **Step 2:** `npx vitest run src/server src/infra/net` → FAIL.
- [ ] **Step 3:** implémenter ; la salle ne range pas la distance (rien à restaurer au réveil).
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** commit `feat(groupe): la distance de chacun circule dans une balade`.

### Task 3: Partir en balade

**Files:**
- Modify: `src/domain/sim/ride.ts`, `src/app/ride-session.ts`, `src/app/group-departure.ts`, `src/app/group-session.ts`, `src/composition/online.ts`, `src/composition/wiring.ts`, le module de composition qui crée `RideSession`
- Test: les tests voisins

**Interfaces:**
- Consumes: `Workout.freeRide`.
- Produces:
```ts
new Ride(route, rider, startM = 0)
RideSession.start(massKg, courseId, behind?, pacing?, fromRecordedM?, atM = 0)
RideSession.joinCourse(courseId: string, atM: number): void   // sortie libre en cours : repart à atM, la distance enregistrée continue
RideSessionDeps.boost?: () => number                          // multiplie la puissance de la simulation, pas celle qu'on enregistre
GroupDeparture.departBalade(plan: GroupPlan, atM: number): { ok: true } | { ok: false; reason: 'missed' | 'run' }
GroupSession.formed: boolean                                  // parti, et pas en balade
GroupLeaveReason |= 'ended'                                   // dit à la salle, comme 'manual'
Wiring.boost?: () => number
```

- [ ] **Step 1: tests qui échouent**
  - `ride` : parti à 500 m, `advance` avance à partir de 500.
  - `ride-session` : `boost` à 1,5 avec 200 W donne la vitesse de 300 W et `tick.powerW` reste 200 ; après `joinCourse(c, 0)` sur 1 km roulé, `recordedM` repart de 1000 ; `start(..., 0, 800)` publie `recordedM` 0 à la position 800.
  - `group-departure` : `departBalade` ne sélectionne ni ne lance de séance, arrête le suivi et la séance en cours, ne pose aucun rythme ; sans trainer → `missed`.
  - `group-session` : en balade, 60 s sans pédaler ne fait pas sortir ; `formed` faux et `markedLeaderSlot` `undefined`.
- [ ] **Step 2:** `npx vitest run src/app src/domain/sim` → FAIL.
- [ ] **Step 3:** implémenter. Dans `composition/online.ts`, `packInfo` et `groupRank` se règlent sur `groups.formed` (en balade : vraies positions à l'écran).
- [ ] **Step 4:** même commande → PASS, puis `npm run build && npm run budget` → sous 168 Kio.
- [ ] **Step 5:** commit `feat(groupe): la sortie repart en balade, sans rythme imposé`.

### Task 4: Pendant la balade

**Files:**
- Create: `src/app/balade-ride.ts`
- Modify: `src/composition/group-ride-kit.ts`, `src/composition/online-kit.ts`, `src/ui/online/online-model.ts` (textes)
- Test: `balade-ride.test.ts`, `group-ride-kit.test.ts`, `online-model.test.ts`

**Interfaces:**
- Consumes: `anchorM`, `helpFor`, `WorldClient.sayDistance`, `departBalade`, `Wiring.boost`.
- Produces:
```ts
class BaladeRide {
  constructor(deps: { now(): number; say(distanceM: number, pedalling: boolean): void; members(): readonly { slot: number }[]; selfSlot(): number | undefined });
  hear(slot: number, distanceM: number, pedalling: boolean): void;
  tick(distanceM: number, powerW: number): { help: number; gapM?: number };
  joinAt(): number | undefined;          // le gros du groupe sans moi ; personne ne pédale : la plus grande distance reçue
  reset(): void;
}
baladeLine(count: number, gapM: number | undefined, help: number): string   // « Balade · 4 · −60 m · Aide +20 % »
```

Branchement (chargé à la demande) : au `go` d'une balade, départ à zéro ; en retard de plus de 15 s, attendre `joinAt()` au plus 3 s. Choix aux carrefours : `setGroupRouting({ choiceFor: () => undefined, decides: false, decide() {} })`. Pendant la balade : ni dérive, ni recalage, ni place selon l'effort ; suivi désactivé ; `boost = 1 + help` ; `elapsedS ≥ durée` → `leave('ended')` ; lancer une séance → `leave('manual')` ; quitter → `boost` à 1 et suivi réactivé.

- [ ] **Step 1: tests qui échouent** : annonce au plus une fois par seconde ; distance muette depuis 10 s ignorée ; numéro absent des membres ignoré ; `joinAt()` `undefined` sans rien reçu ; `baladeLine` aux quatre cas (seul, sans aide, avec aide, devant : « +60 m ») ; dans `group-ride-kit.test`, le départ d'une balade ne pose pas de rythme, l'aide arrive dans `w.boost`, la fin de durée fait quitter, partir en retard attend `joinAt` puis renonce à 3 s.
- [ ] **Step 2:** `npx vitest run src/app/balade-ride.test.ts src/composition src/ui/online` → FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** même commande → PASS.
- [ ] **Step 5:** commit `feat(groupe): ceux de derrière sont aidés`.

### Task 5: Créer et attendre

**Files:**
- Modify: `src/composition/online-kit.ts`, `src/composition/calendar-kit.ts`, `src/ui/online/online-panel.ts`, `src/ui/calendar/calendar-panel.ts`
- Test: tests voisins des modèles et de la composition

**Interfaces — Consumes:** `BALADE_DURATIONS_S`, `baladeValue`, `baladeFromValue`, `GroupSummary.freeRide`.

- [ ] **Step 1: tests qui échouent** : les deux listes « Séance » commencent par « Balade libre · 30 min / 1 h / 1 h 30 / 2 h » ; créer avec `balade:3600` envoie `baladeWorkout(3600)` sans exiger l'ERG ; rejoindre un groupe `freeRide` non plus.
- [ ] **Step 2:** tests → FAIL.
- [ ] **Step 3:** implémenter. Salle d'attente d'une balade : ni profil ni « choisit la route » ; à la place « Chacun roule avec ses watts ; ceux de derrière sont aidés. » Même phrase dans le formulaire du calendrier à la place de l'aide sur l'allure.
- [ ] **Step 4:** tests → PASS.
- [ ] **Step 5:** commit `feat(groupe): créer une balade`.

### Task 6: De bout en bout

**Files:**
- Modify: `tools/e2e/scenarios/group.cjs`, `tools/e2e/scenarios/calendar.cjs`, `tools/e2e/README.md`, `docs/design/groupe.md`
- Create: `src/domain/whatsnew/catalog/2026-12-26-balade-de-groupe.ts`

- [ ] **Step 1:** `group.cjs` : créer une balade, recevoir son `groupState`, voir « Balade · 2 », vérifier que la salle reçoit `groupDistance`, envoyer Lucie 80 m devant → « Aide + » ; capture ; quitter. `calendar.cjs` : programmer une balade, le serveur simulé reçoit `freeRide`.
- [ ] **Step 2:** entrée de nouveauté, `kind: 'new'`, titre « La balade de groupe », cible la liste « En ligne » comme les entrées de groupe voisines ; section « Balade » dans `groupe.md` ; README.
- [ ] **Step 3:** `npx vitest run && npm run lint && npx tsc --noEmit && npm run build && npm run budget` → tout vert, JS ≤ 168 Kio.
- [ ] **Step 4:** commit, pousser, mettre à jour la PR 347 (description, sortie du brouillon), suivre la CI sur desktop, mac, pixel9, iphone13, ipad.
