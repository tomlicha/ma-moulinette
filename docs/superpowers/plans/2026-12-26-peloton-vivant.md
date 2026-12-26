# Un peloton qui vit : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** en séance de groupe, les places du peloton changent (relais, effort, arrêt) et la caméra recule un peu quand du monde est derrière.

**Architecture:** une règle pure (`domain/group/pack.ts`) donne à chaque membre sa place d'après l'horloge du groupe ; `render/riders/group-formation.ts` l'applique aux coureurs reçus ; la vue en déduit la place du joueur en travers, le recul de la caméra et le chevron. Rien n'est envoyé en plus à la salle.

**Tech Stack:** TypeScript, Three.js, Vitest, Playwright.

**Spec:** [2026-12-26-peloton-vivant-design.md](../specs/2026-12-26-peloton-vivant-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts`.
- La physique, l'aspiration, le protocole, la distance et le fichier d'activité ne changent pas. Hors séance de groupe lancée (et hors coureurs virtuels), rien ne change.
- `composition/online.ts` est chargé au lancement (budget 165 Kio) : il n'importe de `pack.ts` et de `render/` que des types.
- En travers, depuis la voie (−1,6 m), positif à gauche : de −1,3 à +1,2 m (la ligne centrale n'est jamais franchie).
- Relais 30 s ; caméra de 4,4 à 6,0 m en arrière et de 1,85 à 2,3 m de haut ; un membre à plus de 30 m (`DRIFT_DISTANCE_M`) reste où le réseau le montre.
- Tests en local : `npm ci` une fois, puis `npx vitest run <fichier>`, `npm run typecheck`, `npm run lint`. Les e2e sur la CI seulement, cinq profils.

## Review Focus

1. Roue libre d'une à deux secondes (0 W) : le coureur garde sa place (tâche 2).
2. Onglet endormi ou image figée 30 s : chacun arrive à sa place sans la dépasser (tâche 1).
3. Un membre arrive ou part en pleine sortie : les autres glissent (tâche 1).
4. Tout le monde arrêté en même temps : ordre stable, pas d'erreur (tâche 1).
5. Groupe de 30 : personne ne se superpose, le peloton reste lisible (tâche 1).

---

### Task 1 : les places du peloton (règle pure)

**Files:** Create `src/domain/group/pack.ts`, `src/domain/group/pack.test.ts`.

**Interfaces (Produces):**

```ts
export const RELAY_S = 30, PACK_ALONG_MS = 2, BEHIND_CLEAR_M = 1;
export interface PackRider { id: number; idle: boolean }            // id : rang d'arrivée
export interface PackPlace { alongM: number; sideM: number }        // alongM positif devant ; sideM depuis la voie
export function packEffort(workout: Workout, ftpW: number, elapsedS: number): number; // fraction de FTP
export function packTargets(riders: readonly PackRider[], elapsedS: number, effort: number): Map<number, PackPlace>; // alongM ≤ 0, 0 = tête
export class Pack {
  /** Places lissées ; `alongM` relatif à `selfId` (le sien vaut 0). */
  update(dtS: number, riders: readonly PackRider[], selfId: number, elapsedS: number, effort: number): ReadonlyMap<number, PackPlace>;
}
```

**Règles de `packTargets`:**

- Ordre : les membres triés par `id`, tournés de `floor(max(0, elapsedS) / RELAY_S) % n` (n : tous les membres, arrêtés compris), puis les arrêtés déplacés à la fin sans changer l'ordre des autres. Un arrêt ne rebat donc pas les places.
- De front, selon l'effort : `≤ 0,65` → 3 ; `≤ 0,90` → 2 ; au-delà → 1, ou 2 à plus de 12 actifs. Jamais plus que le nombre d'actifs.
- Colonnes : 1 → `[0]` ; 2 → `[+0.6, −0.6]` ; 3 → `[+1, 0, −1]`. Rangées espacées de 2,6 m, ou 3,2 m si l'effort dépasse 0,90.
- Arrêtés : un par rangée derrière les actifs, `sideM = −1` (`0` s'il est seul au monde).
- `packEffort` : `targetW / ftpW` de `WorkoutRunner` placé par `seek` ; milieu de la plage sur une plage ; `GROUP_FREE_FRACTION` sur un palier libre et après la fin.

**Règles de `Pack.update`:**

- Chaque coureur va vers sa rangée à `PACK_ALONG_MS` au plus, sans la dépasser. Au premier appel, tout le monde est à sa place ; un nouveau venu ensuite part de la position de `selfId`.
- Qui recule de plus d'une rangée (fin de relais) passe par `sideM = +1,2` jusqu'à une rangée de sa place.
- Puis : quiconque est à plus de 0,5 m derrière soi avec `|sideM − sien| < BEHIND_CLEAR_M` se range à `sien − 1` si `sien > 0`, sinon `sien + 1`.

- [ ] **Step 1 : tests** (`pack.test.ts`), avec `r(ids, idle)` qui fabrique les `PackRider` :
  - `relais` : `[0,1,2,3]`, effort 0,75 : à `elapsedS` 0 → `0:{0,0.6} 1:{0,-0.6} 2:{-2.6,0.6} 3:{-2.6,-0.6}` ; à 30 → `1:{0,0.6} 2:{0,-0.6} 3:{-2.6,0.6} 0:{-2.6,-0.6}`.
  - `selon le bloc` : 3 coureurs à 0,6 → tous `alongM` 0, côtés `[1,0,-1]` ; 4 à 1,0 → `alongM` `[0,-3.2,-6.4,-9.6]`, `sideM` 0 ; 16 à 1,0 → deux de front ; 1 seul → `{0,0}`.
  - `arrêt` : `[0,1,2,3]`, 1 arrêté, 0,75 → `1:{-5.2,-1}`, et `0,2,3` gardent leur ordre.
  - `tous arrêtés` : `alongM` distincts, ordre des `id`, aucun `NaN`.
  - `pas de superposition` : n de 1 à 30, temps 0/30/60, efforts 0,5/0,75/1 : toute paire a `|Δalong| ≥ 1.8` ou `|Δside| ≥ 0.8`, et `sideM` dans `[-1.3, 1.2]`.
  - `même ordre pour tous` : un `Pack` par membre, mêmes appels : `alongM(i) − alongM(j)` identique chez tous.
  - `aucun saut` : 90 s à `dt` 0,05 avec un départ, une arrivée et un arrêt : `|Δ alongM|` d'un appel au suivant ≤ `2 × PACK_ALONG_MS × dt + 1e-9`.
  - `image figée` : après un changement de relais, un appel à `dt` 30 → exactement les cibles.
  - `personne derrière dans l'axe` : pour chaque `selfId`, sur 90 s : qui a `alongM < -0.5` a `|sideM − sien| ≥ 1 − 1e-9`.
  - `packEffort` : palier 0,7 → 0,7 ; libre → 0,6 ; après la fin → 0,6 ; temps négatif → premier palier.
- [ ] **Step 2 :** `npx vitest run src/domain/group/pack.test.ts` → échec (module absent).
- [ ] **Step 3 :** écrire `pack.ts`.
- [ ] **Step 4 :** même commande → tout passe.
- [ ] **Step 5 :** commit `feat(groupe): les places d'un peloton qui vit`.

### Task 2 : la formation sur les coureurs reçus

**Files:** Modify `src/render/riders/group-formation.ts`, `group-formation.test.ts`, `src/render/riders/traffic.ts`, `traffic.test.ts`, `src/infra/net/world-client.ts` (champ `inPack?: true` à côté de `sideM`).

**Interfaces:**
- Consumes : `Pack`, `packEffort` (tâche 1).
- Produces :

```ts
export interface PackInfo { elapsedS: number; selfRank: number; workout: Workout; ftpW: number }
export interface Formation { riders: readonly RemoteRiderView[]; selfSideM: number; behind: boolean }
export class GroupFormation {
  update(dtS: number, riders: readonly RemoteRiderView[], self: { dist: number; speedMs: number; powerW: number },
         info: PackInfo | undefined, pointAt: (d: number) => JourneyPoint): Formation;
}
// traffic.ts : self: { point: JourneyPoint; speedMs: number; sideM?: number }
```

**Règles:** remplace `inFormation` (`ROW` et `ROW_M` disparaissent) ; `setVirtualRiders` reste. Sont du peloton : soi et les membres (`groupRank ≥ 0`) à 30 m au plus. Ils sont posés à `pointAt(dist + alongM)`, avec `sideM`, `inPack: true` et **ma** vitesse (une autre déclencherait les dépassements). Arrêté : `!riding` ou `powerW ≤ IDLE_POWER_W` depuis 3 s d'affilée ; il redevient actif aussitôt. `behind` : un autre a `alongM` entre −8 et −0,5. Sans `info` mais avec des coureurs virtuels : peloton de soi (id −1) et d'eux, horloge propre qui cumule `dtS`, effort 0,75. L'effort se recalcule une fois par seconde de groupe, pas à chaque image.

- [ ] **Step 1 : tests** (réécrire ceux de `inFormation`, garder la fabrique `rider`) :
  - `place les membres autour de moi` : `rider(2, me+8, 0)`, `selfRank` 1, séance à 0,7 → `point.x === me`, `sideM` 0,6, `selfSideM` −0,6, `inPack`, vitesse = la mienne, cadence = la sienne, `behind` faux.
  - `un membre à plus de 30 m, ou un non-membre` : inchangés (mêmes objets), `selfSideM` 0.
  - `roue libre` : `powerW` 0 pendant 2 s → même place ; 5 s → il passe derrière (`point.x < me` une fois glissé) et `behind` vrai.
  - `hors groupe` : sans `info` ni virtuels → le même tableau, `selfSideM` 0, `behind` faux.
  - `virtuels` : 3 sans `info` → 3 coureurs `inPack` aux numéros distincts ; sur 120 s, `behind` est vrai à un moment ; `speedMs` 0 → ils sont arrêtés (`cadenceRpm` 0, `riding` faux).
  - `traffic.test.ts`, `ma place dans le peloton` : voie −1,6, `sideM` 0,6, 5 s d'appels → `self` à −1,0 ± 0,05.
- [ ] **Step 2 :** `npx vitest run src/render/riders/group-formation.test.ts src/render/riders/traffic.test.ts` → échec.
- [ ] **Step 3 :** écrire `GroupFormation` ; dans `Traffic.update`, la base du joueur est `laneM + (self.sideM ?? 0)`.
- [ ] **Step 4 :** même commande → passe.
- [ ] **Step 5 :** commit `feat(groupe): relais, effort et arrêt dans le peloton`.

### Task 3 : caméra, chevron et branchement

**Files:**
- Create `src/render/core/chase-pack.ts`, `chase-pack.test.ts`.
- Modify `src/render/riders/leader-marker.ts` et son test, `src/render/ride-view.ts`, `src/composition/{wiring,ride,online,hud}.ts`.

**Interfaces:**
- Consumes : `GroupFormation`, `PackInfo`, `Formation` (tâche 2).
- Produces : `PACK_BACK_M = 1.6`, `PACK_UP_M = 0.45`, `chasePull(pull: number, behind: boolean, dtS: number): number` (0 à 1, exponentielle à 1/s) ; `RideView.setPack(source: () => PackInfo | undefined)` ; `Wiring.packInfo: () => PackInfo | undefined` ; attribut `data-chase` du canevas (recul en m, au dixième, hors cabine).

- [ ] **Step 1 : tests.**
  - `chase-pack.test.ts` : `chasePull(0,true,0.1)` dans `]0, 0.15[` ; `chasePull(0,true,10)` > 0,99 ; `chasePull(1,false,10)` < 0,01 ; `chasePull(0,true,1000)` ≤ 1.
  - `leader-marker.test.ts` : `meneur dans le peloton, derrière moi` : `{ ...lucie(-5), inPack: true }`, non dessiné → ni `beacon`, puis sans `inPack` à −300 → `beacon` présent.
- [ ] **Step 2 :** `npx vitest run src/render/core/chase-pack.test.ts src/render/riders/leader-marker.test.ts` → échec.
- [ ] **Step 3 :** écrire `chasePull` ; dans `LeaderMarker.update`, pas de chevron pour un meneur `inPack` (appeler `sight.look(undefined, …)` pour remettre son seuil à zéro).
- [ ] **Step 4 : brancher la vue** (`ride-view.ts`) : `formation.update` à la place de `inFormation` (`powerW` vient de `this.state`) ; `selfSideM` passe à `traffic.update` ; `back = CHASE_BACK_M + PACK_BACK_M × pull`, `up = CHASE_UP_M + PACK_UP_M × pull`, la cabine s'ajoutant comme aujourd'hui ; `data-chase` écrit comme `data-lane`.
- [ ] **Step 5 : brancher la composition :** `ride.ts` pose `w.packInfo = () => undefined` ; `online.ts` renvoie `{ elapsedS, selfRank, workout, ftpW }` quand `groups.running` et que `w.world.slot` est dans `members()`, sinon `undefined` ; `hud.ts` appelle `v.setPack(() => w.packInfo())` à côté de `setLeader`.
- [ ] **Step 6 :** `npx vitest run && npm run typecheck && npm run lint && npm run build && npm run budget` → tout passe, budget tenu.
- [ ] **Step 7 :** commit `feat(sortie): le peloton bouge, la caméra recule un peu`.

### Task 4 : scénario, captures, nouveauté, docs

**Files:** Modify `tools/e2e/scenarios/group.cjs`, `tools/e2e/impact.cjs`, `tools/e2e/README.md`, `docs/design/groupe.md` ; create `src/domain/whatsnew/catalog/2026-12-26-peloton-vivant.ts`.

- [ ] **Step 1 : scénario `group`**, après « trois coureurs virtuels » : `peloton : la caméra recule quand du monde est derrière` (attendre `data-chase` ≥ 5,5, 90 s au plus), capture `10-peloton-recul` ; puis virtuels à 0 et `seul de nouveau : la caméra revient` (`data-chase` = `4.4`, 30 s au plus). Les étapes existantes du meneur ne changent pas.
- [ ] **Step 2 : `impact.cjs`,** bloc `group` : ajouter `src/render/core/chase-pack.ts`, `src/render/ride-view.ts`, `src/render/riders/leader-marker.ts` ; `npx vitest run tools/e2e` → passe.
- [ ] **Step 3 : captures** à 2, 5 et 16 coureurs virtuels, desktop et iPhone 13 (844 × 390), avec le skill `design-iteratif` : son cycliste jamais masqué, personne en gros plan à la place de la caméra, pas de va-et-vient. Régler à l'œil les valeurs de `pack.ts` et `chase-pack.ts`, tests et spec suivant.
- [ ] **Step 4 : nouveauté** `improved`, titre « Un peloton qui vit », texte « En séance de groupe, vous vous relayez : on roule serré en récupération et la file s’étire à l’effort. », `icon: 'route'`, `target: { view: 'sortie', label: 'Ouvrir la sortie' }` ; `npx vitest run src/domain/whatsnew` → passe.
- [ ] **Step 5 : docs :** `groupe.md` (section « Principe » et « Repérer le meneur » : relais, effort, arrêt, caméra, chevron) et la ligne `group` de `tools/e2e/README.md`.
- [ ] **Step 6 :** `npx vitest run && npm run lint && npm run typecheck` ; commit, pousser (la PR 335 se met à jour), vérifier la CI sur les cinq profils.
