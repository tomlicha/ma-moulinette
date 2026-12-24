# La tenue vue par les autres, à vélo ou à pied : Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** les autres coureurs voient mes pièces, et un coureur à pied est dessiné en train de courir, sur la route comme derrière la porte du garage.

**Architecture:** la page annonce son « allure » (sport et pièces de la tenue de ce sport) par un message texte que la salle garde et rediffuse, comme le personnage. La vue peint la couleur de la salle puis les pièces par-dessus, et choisit `Rider` ou `Runner` selon le sport. Les courses à pied envoient leur position à la salle, ce qu'elles ne font pas aujourd'hui.

**Tech Stack:** TypeScript, three.js (WebGPU), Cloudflare Durable Object, Vitest, Playwright (`tools/e2e/`).

**Spec:** [2026-12-23-tenue-vue-par-les-autres-design.md](../specs/2026-12-23-tenue-vue-par-les-autres-design.md)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; branchement dans `src/composition/`.
- À pied dès que le garage est en course, même avant le départ, sauf pendant une sortie à vélo.
- Maillot et cadre sans pièce choisie : couleur de la salle (`kitFor(slot)`) ; à pied, le maillot seul.
- Écussons et combinaisons : sur les trois coureurs les plus proches (`FULL_DETAIL`) ; les couleurs sur tous.
- Un coureur à pied ne donne aucune aspiration.
- Mon nom n'apparaît jamais sur le dos d'un autre.
- Pas de gel à la première apparition d'un coureur à pied ou d'une combinaison (lire le skill `scenes-animees` avant les tâches 4 à 6).
- Le catalogue des pièces (`wardrobe/pieces.ts`) reste hors du lancement (`npm run budget`).
- Aucune fréquence cardiaque dans la salle.
- Textes en français, au tutoiement. Commits terminés par les deux lignes d'attribution de la session.

## Amendements du 24 décembre (priment sur les tâches ci-dessous)

- `PROTOCOL_VERSION = 6` (la 5 est prise par les rendez-vous), pas 4.
- `Look` vit dans `src/domain/progress/wardrobe/look.ts` : `{ sport, outfit, activity }`, `Activity = 'idle' | 'free' | 'workout' | 'group' | 'run'`, `ACTIVITY_LABEL`, `isParked(r)` (`activity === 'idle' && !riding`). Emplacements : 16 au plus, noms de 16 caractères au plus.
- Tâche 3 : une seule boucle d'une seconde (`src/composition/presence.ts`) appelle `LookAnnouncer.check()` et `world.keepAlive()` ; pas d'appels dispersés. `WorldClient.parkedAt?: () => NetPosition | undefined` donne la place de qui n'a pas roulé.
- Salle : instantanés toutes les 2 s quand personne ne roule ; `who` donne `activity` et `riding: false` pour un coureur à pied ; pas de suivi d'un coureur à pied.
- Route : coureurs à l'arrêt au bord droit, hors trafic, hors aspiration, hors encart ; l'activité sous le nom.
- Garage et liste « En ligne » : l'activité écrite ; la foulée derrière la porte suit `activity === 'run'`.

## Review Focus

1. Un ami passe du vélo à la course pendant qu'il est à l'écran : un seul corps, le bon, sans fantôme (tâche 5).
2. Un porteur de combinaison s'éloigne et revient sans cesse : ni textures ni abonnements au nom qui s'accumulent (tâche 4).
3. Ma connexion tombe puis revient, ou la salle se réveille : les allures sont toujours là (tâches 1 et 2).
4. Le modèle du coureur à pied ne se charge pas : le coureur paraît à vélo plutôt qu'absent, sans erreur répétée (tâche 5).
5. Une allure mal formée, trop longue ou avec une pièce inconnue : ignorée, le coureur reste dessiné (tâches 1 et 4).

---

### Task 1: L'allure dans la salle

**Files:**
- Modify: `src/domain/progress/wardrobe/saved.ts`, `src/infra/net/group-protocol.ts`, `src/server/room.ts`, `src/infra/net/protocol.ts`, `worker/world-room.ts` (seulement si le type `Member` l'exige)
- Test: `saved.test.ts`, `group-protocol.test.ts`, `room.test.ts`, à côté de chacun

**Interfaces:**
- Produces, dans `saved.ts` :
  - `type LookSport = 'bike' | 'run'` ; `interface Look { sport: LookSport; outfit: Record<string, string | undefined> }`
  - `const DEFAULT_LOOK: Look` (`{ sport: 'bike', outfit: {} }`) ; `MAX_LOOK_SLOTS = 16`
  - `checkLook(raw: unknown): Look | undefined`
  - `lookOf(wardrobe: Wardrobe, sport: LookSport): Look` : `outfit` à vélo, `runOutfit ?? {}` à pied
- Produces, sur le fil : client `{ type: 'look', sport, outfit }` (au plus `MAX_LOOK_CHARS = 1000`) ; serveur `{ type: 'look', slot, sport, outfit }` ; `welcome.members[].look?: Look` ; `Member.look?: Look`. `PROTOCOL_VERSION = 4`.

- [ ] **Step 1: tests**
  - `checkLook refuse un sport inconnu, 17 emplacements, un id hors [a-z0-9-]{1,48}` → `undefined` ; une pièce inconnue mais bien formée est gardée.
  - `lookOf à pied sans tenue de course` → `{ sport: 'run', outfit: {} }`.
  - `parseClientMessage accepte une allure de 12 emplacements` (plus de 256 caractères) et refuse au-delà de 1000.
  - `la salle annonce une allure au prochain instantané, une seule fois, la dernière` (deux `look` puis `tick`), pas à son auteur.
  - `un arrivant reçoit l'allure dans welcome` ; `restore d'un Member avec allure la redonne`.
  - `Member sérialisé avec 16 emplacements de 48 caractères tient sous 2048 octets`. Si non, abaisser les bornes d'identifiant dans `checkLook`.
- [ ] **Step 2:** `npx vitest run src/domain/progress/wardrobe src/infra/net src/server` → les nouveaux échouent.
- [ ] **Step 3:** implémenter, sur le modèle de `figure` / `figureDirty` dans `room.ts`. Compléter l'en-tête de `protocol.ts` (« 4 : l'allure »).
- [ ] **Step 4:** même commande → tout passe.
- [ ] **Step 5:** commit « feat(salle): chaque coureur annonce sa tenue et son sport ».

### Task 2: Le client connaît l'allure des autres

**Files:**
- Modify: `src/infra/net/world-client.ts`
- Test: `src/infra/net/world-client.test.ts` (à créer, à côté de `world-client-close.test.ts`)

**Interfaces:**
- Consumes: `Look`, `DEFAULT_LOOK`, `checkLook` (tâche 1).
- Produces: `setLook(look: Look): void` ; `lookOf(slot: number): Look` ; `onLook?: () => void` ; `jerseyColorOf?: (outfit: Look['outfit']) => number | undefined` ; `RemoteRiderView` gagne `sport: LookSport`, `outfit: Look['outfit']`, `jerseyColor?: number`.

- [ ] **Step 1: tests**
  - `welcome et look remplissent lookOf ; leave l'efface ; un look mal formé est ignoré`.
  - `setLook n'envoie que s'il change` ; `l'allure est renvoyée après une reconnexion` ; l'allure par défaut n'est pas envoyée à la connexion.
  - `riders() porte sport, outfit et jerseyColor`.
- [ ] **Step 2:** `npx vitest run src/infra/net/world-client` → échec.
- [ ] **Step 3:** implémenter comme `setFigure`.
- [ ] **Step 4:** → passe.
- [ ] **Step 5:** commit « feat: le client garde la tenue et le sport des autres ».

### Task 3: Ma page s'annonce, et les courses deviennent visibles

**Files:**
- Create: `src/app/look-announcer.ts`
- Modify: `src/composition/{wardrobe,run,ride,wiring}.ts`, `src/app/ride-session.ts`
- Test: `src/app/look-announcer.test.ts`, `src/app/ride-session.test.ts`

**Interfaces:**
- Consumes: `lookOf`, `world.setLook`, `RemoteRiderView.sport`.
- Produces: `class LookAnnouncer { constructor(deps: { wardrobe(): Wardrobe; garageSport(): LookSport; riding(): boolean; send(look: Look): void }); check(): void }` ; `w.announceLook(): void`, défini par `composeWardrobe`.

- [ ] **Step 1: tests**
  - `garage en course : allure run avec runOutfit` ; `pendant une sortie à vélo : bike, même garage en course`.
  - `ride-session : un coureur à pied à 3 m/s à 2 m devant ne donne aucune aspiration (draft === 0)`, un cycliste à la même place en donne.
- [ ] **Step 2:** `npx vitest run src/app/look-announcer src/app/ride-session` → échec.
- [ ] **Step 3:** implémenter. `announceLook` est appelé : au lancement, au changement du vestiaire, à `w.dressSport`, au départ et à l'arrêt d'une sortie à vélo. Dans `composition/run.ts`, envoyer à la salle comme `composition/ride.ts` : à chaque `tick`, `{ pos: w.journey.locate(r.distanceM), speedMs: r.speedKmh / 3.6, powerW: r.powerW, cadenceRpm: r.cadenceSpm, riding: true }` ; à `stopped`, la même place à l'arrêt, forcé. `composeWardrobe` pose `world.jerseyColorOf` à partir du `paintsOf` chargé à part, à la première allure reçue (`onLook`).
- [ ] **Step 4:** `npx vitest run src/app && npx tsc --noEmit && npm run lint` → passe.
- [ ] **Step 5:** commit « feat: une course à pied se voit des autres, sans donner d'aspiration ».

### Task 4: Les cyclistes portent leurs pièces, à leur nom

**Files:**
- Create: `src/render/riders/rider-kit.ts`
- Modify: `src/render/core/region-material.ts` (type `Kit`), `src/render/riders/{others,rider,chest-logo,suit-print}.ts`
- Test: `rider-kit.test.ts`, `others.test.ts`, `rider.test.ts`, à côté de chacun

**Interfaces:**
- Consumes: `paintsOf`, `kitFor`, `RemoteRiderView.sport/outfit/name`.
- Produces: `kitOfRider(r: { slot: number; name: string; sport: LookSport; outfit: Look['outfit'] }, prints: boolean): Kit` ; `Kit.wearer?: string` (absent : moi, lu dans `wearerName` et suivi) ; `ChestLogo.dispose()`, `Rider.dispose()`.

- [ ] **Step 1: tests**
  - `sans pièce : maillot et cadre de kitFor(slot)` ; à pied : maillot seul.
  - `un maillot choisi remplace la couleur de la salle, le cadre la garde`.
  - `prints faux : pas de logo` ; `wearer vaut le nom du coureur` ; `une pièce inconnue laisse la couleur de la salle`.
  - `SuitPrint avec un porteur nommé ne s'abonne pas à wearerName` ; sans porteur, `dispose` se désabonne.
  - `OthersLayer repeint un coureur dont l'allure change, sans le recréer` ; `retirer un coureur appelle Rider.dispose`.
- [ ] **Step 2:** `npx vitest run src/render/riders` → échec.
- [ ] **Step 3:** implémenter. `ChestLogo.apply` passe le `Kit` entier à ses rappels différés (il ne passe aujourd'hui que `{ logo }`, ce qui perdrait le porteur). `Rider.setAvatar` libère l'écusson précédent. `OthersLayer` ne repeint que si la clé (sport, tenue, nom, `prints = close`) change.
- [ ] **Step 4:** → passe.
- [ ] **Step 5:** commit « feat: les autres cyclistes portent leur tenue ».

### Task 5: Les coureurs à pied sur la route

**Files:**
- Modify: `src/render/riders/{others,runner}.ts`, `src/render/ride-view.ts`
- Test: `src/render/riders/others.test.ts`

**Interfaces:**
- Consumes: `kitOfRider`, `loadRunnerAvatar(figure)`, `nextGait(current, speedMs, 1.75)` (`domain/run/stride.ts`).
- Produces: `OthersLayer` reçoit un paramètre `loadRunner?: (figure: Figure) => Promise<THREE.Group>` et `prepare?: (o: THREE.Object3D) => Promise<unknown>` (compilation avant affichage) ; `Runner.dispose()` ; `OthersLayer.state(): { slot: number; sport: LookSport; prints: boolean; wearer: string; jersey?: number }[]`, exposé en développement par `__moulinetteOthers`.

- [ ] **Step 1: tests**
  - `un coureur run est un Runner, sans vélo` (`BIKE_NODE.crankset` absent de son groupe).
  - `il passe de bike à run puis revient : toujours un seul corps dans group`.
  - `le modèle du coureur pas encore chargé : il garde son corps d'avant` ; `en échec : dessiné à vélo, et le chargement n'est pas relancé à chaque image`.
  - `aucun coureur run : loadRunner jamais appelé`.
- [ ] **Step 2:** `npx vitest run src/render/riders/others` → échec.
- [ ] **Step 3:** implémenter. Même place, voie, nom et couronne qu'un cycliste ; pas de dévers appliqué au corps (un coureur reste debout). `animate(dtS, cadenceRpm, gait, speedMs)`, gait `stand` si `!riding`. Pas de modèle allégé pour les coureurs à pied dans cette tâche.
- [ ] **Step 4:** → passe.
- [ ] **Step 5:** commit « feat: un ami qui court se voit courir sur la route ».

### Task 6: Les amis derrière la porte du garage

**Files:**
- Modify: `src/render/garage/{garage-outside,garage-view}.ts`, `src/composition/garage-kit.ts`
- Test: `src/render/garage/garage-outside.test.ts`

**Interfaces:**
- Consumes: `world.lookOf(slot)`, `world.onLook`, `kitOfRider`, `loadGarageRunnerAvatar`.
- Produces: `OutsideFriend { slot; riding; name: string; sport: LookSport; outfit: Look['outfit'] }` ; `GarageOutside.setRunners(avatar: THREE.Group): void` ; constructeur avec `makeRunner` injectable à côté de `makeRider` ; en développement `__moulinetteFriends` : `{ slot, sport, shown: 'bike' | 'run' }[]`.

- [ ] **Step 1: tests**
  - `un ami run : le coureur à pied paraît, le cycliste de la place est caché`, et l'inverse quand il repasse à vélo.
  - `run et riding : pose de foulée ; run sans riding : debout` (arguments reçus par le faux `animate`).
  - `au départ, le coureur sort en courant` ; `au repos, aucun animate après la pose` (`moving` faux).
  - `un ami porte kitOfRider(..., true)`, donc son nom et non le mien.
- [ ] **Step 2:** `npx vitest run src/render/garage/garage-outside` → échec.
- [ ] **Step 3:** implémenter. Le modèle du coureur se charge au premier ami `run`, puis ses matières se compilent avant qu'il paraisse (comme `setRiders`). `garage-kit` redonne les amis à la vue sur `onLook` comme sur un changement de la porte, puis redessine.
- [ ] **Step 4:** `npx vitest run src/render/garage && npx tsc --noEmit` → passe.
- [ ] **Step 5:** commit « feat: derrière la porte, mes amis à pied sont à pied ».

### Task 7: La carte et les coureurs proches

**Files:**
- Modify: `src/ui/ride/{ride-map,ride-map-scene,near-riders}.ts`, `src/render/riders/others-model.ts`
- Test: `others-model.test.ts`, `ride-map-scene.test.ts`, à côté

**Interfaces:**
- Consumes: `RemoteRiderView.jerseyColor`.
- Produces: `riderColor(slot: number, jerseyColor?: number): string` (`#rrggbb` si donné, sinon la teinte de la place) ; `Nearby.jerseyColor?: number`.

- [ ] **Step 1: tests** : `riderColor(2, 0xff6b5a) === '#ff6b5a'` ; sans couleur, inchangé ; `nearby et la scène de la carte transmettent jerseyColor`.
- [ ] **Step 2:** `npx vitest run src/render/riders/others-model src/ui/ride` → échec.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** → passe.
- [ ] **Step 5:** commit « feat: la carte suit la couleur du maillot ».

### Task 8: Bout en bout, apparence, docs

**Files:**
- Create: `tools/e2e/scenarios/tenue.cjs`, `src/domain/whatsnew/catalog/2026-12-23-tenue-vue-par-les-autres.ts`
- Modify: `tools/e2e/impact.cjs`, `docs/design/{defis,salle,course-a-pied}.md`

**Interfaces:**
- Consumes: `__moulinetteOthers`, `__moulinetteFriends`.

- [ ] **Step 1: scénario** `tenue`, salle simulée comme `online.cjs`, deux amis (l'un à vélo avec `jersey-corail`, l'autre à pied) :
  - derrière la porte : `__moulinetteFriends` donne `shown` `bike` puis `run` ;
  - en sortie : `__moulinetteOthers` donne les mêmes sports, le maillot `0xff6b5a`, `wearer` égal au nom de l'ami ;
  - garage en course avec le tapis simulé (comme `run.cjs`) : la page envoie `look` `run`, puis des états binaires pendant la course.
- [ ] **Step 2:** entrée de nouveauté (`kind: 'new'`, titre « Ta tenue se voit », texte « Les autres te voient avec les pièces que tu as choisies, et un ami qui court apparaît en train de courir, sur la route comme derrière la porte du garage. ») ; mettre à jour les trois docs (morceau 3 « fait »).
- [ ] **Step 3:** `npm test && npm run lint && npx tsc --noEmit && npm run build && npm run budget` → tout passe.
- [ ] **Step 4:** skill `design-iteratif` : captures de près d'un coureur à pied, d'un cycliste habillé et d'une combinaison d'ami, sur la route et derrière la porte ; corriger jusqu'à un résultat propre.
- [ ] **Step 5:** commit, push, puis `gh api -X POST repos/tomlicha/ma-moulinette/actions/workflows/e2e.yml/dispatches -f ref=claude/tenue-vue-par-les-autres` → les cinq profils passent.
