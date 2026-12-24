# Garage, lot 2 « La porte » : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** à la porte du garage, on voit sans rien toucher qui est dehors et le prochain rendez-vous ; la porte touchée ouvre « Avec les amis », et le bandeau disparaît.

**Architecture:** le panneau « Avec les amis » est le panneau du calendrier (`ui/calendar/`) avec une rangée d'amis et sans mes séances. `app/garage-door.ts` dit qui est dehors, le choix du rendez-vous de l'enseigne est une règle pure (`domain/group/`), et l'enseigne et les noms sont posés par-dessus la porte par `ui/home/`.

**Tech Stack:** TypeScript, Three.js, Cloudflare D1, Vitest, scénarios Playwright (`tools/e2e`).

**Spec:** [docs/superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md](../specs/2026-12-24-garage-tableau-porte-amis-design.md). Lot 2 seulement ; le lot 3 (inviter) aura son plan.

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; une classe par responsabilité, dépendances injectées, un test à côté ; le branchement va dans `src/composition/`.
- Textes exacts : « Avec les amis », « Prochains rendez-vous », « + Programmer une séance à plusieurs », « Tous les coureurs », « Salle ouverte · Rejoindre », « Demain · 18:30 Sweet spot », « Rejoindre », « en sortie », « en ligne ».
- Au repos : trois noms au plus, « Léa ▸ » en orange s'il roule, « Zoé » avec un point vert sinon ; prénom seul, coupé vers 70 px ; aucun chevauchement entre noms, ni avec « Moi », ni avec l'enseigne.
- Toucher un nom ouvre le panneau, il ne rejoint pas.
- Ancien menu, ou sans scène 3D : la pastille « Calendrier » ouvre « À venir » avec tout, comme aujourd'hui, et la pastille « Salle ouverte » reste.
- Pas de bouton « Inviter » (lot 3) : la tuile d'un ami qui ne roule pas n'a pas de geste.
- Cinq profils (desktop, mac, pixel9, iphone13, ipad) ; iPhone 844 × 390 plein écran. Les e2e se jouent sur la CI, jamais en local.
- Budget de lancement (`npm run budget`) : tout ce lot reste dans les morceaux chargés à part.
- Noms venus d'autres coureurs en `textContent`. Textes au tutoiement, sans jargon.
- Chaque commit finit par les lignes `Co-Authored-By` et `Claude-Session` de la session.

## Review Focus

1. Panneau ouvert, un ami part ou change de place : sa tuile disparaît ; un toucher sur une place périmée ne fait rien et ne casse rien (tâche 3).
2. Vestiaire, vitrine, ordinateur, fiche, carte ou départ : ni nom ni enseigne ne flotte par-dessus (tâches 4 et 5).
3. « Salle ouverte » touchée sans trainer connecté : la raison se lit dans le panneau, rien d'autre ne se passe (tâche 5).
4. Nom de séance très long, beaucoup d'inscrits, écran 844 × 390 : l'enseigne est coupée proprement et tient dans l'écran (tâches 2 et 5).
5. Sans compte ou hors ligne : pas d'enseigne pour un visiteur, le panneau dit de relier son compte ; les rendez-vous déjà chargés restent (tâches 3 et 5).

**Avant de commencer :** branche `claude/garage-lot2-porte`, partie de `claude/garage-lot2-plan` (ou de `main` si la PR du plan est fusionnée) ; `npm ci --ignore-scripts`.

---

### Task 1: Le serveur dit si le créateur est un ami

La spec range ce champ avec le serveur du lot 3 ; l'enseigne en a besoin dès maintenant (« ou créé par un ami »). Aucune migration : la table `friends` existe.

**Files:** Modify `src/infra/net/events-protocol.ts`, `src/server/events.ts`, `worker/event-store.ts` ; test `worker/event-store.test.ts`.

**Interfaces:**
- Produces: `GroupEvent.friend: boolean` : le créateur est quelqu'un que j'ai ajouté. `StoredEvent.friend?: boolean`.

- [ ] **Step 1: Write the failing test** : `dit si le créateur est de mes amis`. `lea` crée ; `tom`, qui n'a ajouté personne, lit `friend: false` ; après `INSERT INTO friends (user_id, friend_id, created_at) VALUES ('tom', 'lea', 0)`, il lit `friend: true` ; `lea` lit `friend: false` sur le sien ; avec seulement `('lea', 'tom', 0)` (elle l'a ajouté, pas lui), `tom` lit `false`.
- [ ] **Step 2:** `npx vitest run worker/event-store.test.ts` — Expected: FAIL, `friend` absent.
- [ ] **Step 3:** colonne `EXISTS (SELECT 1 FROM friends f WHERE f.user_id = ?1 AND f.friend_id = e.creator_id) AS friend` dans la requête commune à `listFor` et `find` ; `wire` envoie `friend: e.friend ?? false`.
- [ ] **Step 4:** même commande — Expected: PASS. `npm run typecheck` — Expected: aucune erreur.
- [ ] **Step 5: Commit** `feat(rendez-vous): la liste dit si le créateur est un ami`

### Task 2: Quel rendez-vous va sur l'enseigne, et ses mots

**Files:** Modify `src/domain/group/calendar.ts`, `src/ui/calendar/calendar-model.ts` ; tests à côté.

**Interfaces:**
- Consumes: `GroupEvent.friend`.
- Produces: `signEvent<E extends Dated & { friend: boolean }>(events: readonly E[], now: number): { event: E; open: boolean } | undefined` (domain) ; `initials(name: string): string` et `signContent(e: GroupEvent, open: boolean, now: number): DoorSign`, avec `interface DoorSign { id: string; open: boolean; title: string; riders: string[] }` (calendar-model).

Règle : parmi les rendez-vous ni annulés ni finis où je suis inscrit ou créés par un ami. D'abord la salle ouverte d'un rendez-vous où je suis inscrit (`roomWindow`), sinon le départ le plus proche. La salle ouverte d'un ami où je ne suis pas inscrit se montre comme un rendez-vous ordinaire.

- [ ] **Step 1: Write the failing tests** :
  - `ne retient ni l'inconnu, ni l'annulé, ni le fini` : trois rendez-vous de ces sortes → `undefined`.
  - `prend le plus proche, inscrit ou d'un ami` ; `une salle ouverte où je suis inscrit passe devant` (`open: true`) ; `la salle ouverte d'un ami sans moi reste open: false`.
  - `signContent` : demain 18:30 → `title` = `Demain · 18:30 Sweet spot` ; jour même → `Aujourd’hui · …` ; plus loin → `Sam. 27 · …` (même abréviation que le tableau) ; salle ouverte → `Salle ouverte · Rejoindre`.
  - `initials('Léa Martin')` = `LM`, `initials('tom')` = `T`, `initials('  ')` = `?` ; six inscrits → `riders` = quatre initiales puis `+2`.
- [ ] **Step 2:** `npx vitest run src/domain/group src/ui/calendar` — Expected: FAIL (fonctions absentes).
- [ ] **Step 3:** les implémenter. Réutiliser `weekDate` (`domain/workout/today-choice.ts`) pour le jour court.
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5: Commit** `feat(calendrier): le rendez-vous de l'enseigne`

### Task 3: Le panneau « Avec les amis »

La porte touchée ouvre ce panneau à la place du bandeau. Les noms restent ceux d'aujourd'hui jusqu'à la tâche 4.

**Files:** Modify `src/app/garage-door.ts` (+test), `src/ui/calendar/calendar-panel.ts`, `src/ui/calendar/calendar.css`, `src/composition/calendar.ts`, `calendar-kit.ts`, `wiring.ts`, `garage-kit.ts`, `src/ui/home/garage-visitors-view.ts`, `src/ui/home/home.css`.

**Interfaces:**
- Produces:
  - `DoorState` gagne `friends: readonly Visitor[]` (tous les amis en ligne, ceux qui roulent d'abord). `GarageDoor` : `open()`, `close()`, `join(slot)` (remplace `toggle` et `pick`).
  - `wiring.ts` : `interface FriendsAtDoor { state(): DoorState; onChange(cb: () => void): () => void; join(slot: number): void; everyone(): void; closed(): void }` et `w.calendar.openWithFriends(f: FriendsAtDoor): void`.
  - `CalendarView.friends?: { connected: boolean; list: readonly Visitor[]; notice?: string }` : présent, le panneau est « Avec les amis ». `CalendarActions.join(slot: number)` et `everyone()`.

Ce que montre le mode « Avec les amis » : titre ; une tuile par ami (`.cal-friend`, nom, « en sortie » avec le bouton « Rejoindre », ou « en ligne »), la rangée défile à l'horizontale ; sans compte relié, « Relie ton compte à l’ordinateur pour voir tes amis » ; sans ami, « Aucun ami en ligne » ; le titre « Prochains rendez-vous » puis `calendarDays(events, [], now)` ; au pied, fixes, « + Programmer une séance à plusieurs » et « Tous les coureurs ».

- [ ] **Step 1: Write the failing tests** dans `garage-door.test.ts` :
  - `publie tous les amis en ligne, au-delà des trois visibles` (cinq amis : `friends.length` 5, `shown.length` 3, ceux qui roulent d'abord).
  - `rejoindre un ami qui roule ferme la porte puis le rejoint` ; les refus actuels restent dans `notice`.
  - `rejoindre une place que plus personne n'occupe ne fait rien` (`join(99)` : rien rejoint, aucune erreur).
- [ ] **Step 2:** `npx vitest run src/app/garage-door.test.ts` — Expected: FAIL.
- [ ] **Step 3:** adapter `GarageDoor`.
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5:** le panneau et son branchement. `garage-kit` : la porte touchée fait `door.open()`, `stage.visit('door')` et `w.calendar.openWithFriends(…)` ; `everyone` ferme le panneau puis touche la pastille « En ligne » ; la porte fermée (`state.open` faux) ferme le panneau, et le panneau fermé (croix, voile, Échap) ferme la porte et rend le focus à la porte. Retirer le bandeau (`.garage-door-bar`), ses styles et l'écoute d'Échap devenue inutile ; le nom d'ami touché ouvre le panneau ; le haut des noms (`minTop`) se mesure au bas de l'en-tête de l'accueil, et non plus à celui du bandeau. Un panneau qui ne se charge pas referme la porte.
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test` — Expected: tout passe.
- [ ] **Step 7: Commit** `feat(garage): la porte ouvre « Avec les amis »`

### Task 4: Les noms au repos

**Files:** Modify `src/app/garage-door.ts` (+test), `src/ui/home/garage-visitors-view.ts`, `src/ui/home/home.css`, `src/composition/garage-kit.ts`.

**Interfaces:**
- Produces: `GarageDoor.setVisible(on: boolean)` (remplace `look`) ; `DOOR_REST_MS = 30_000`.

- [ ] **Step 1: Write the failing test** : `garage à l'écran, porte fermée, elle redemande toutes les 30 s` (demande immédiate, puis une par minuterie de `DOOR_REST_MS`) ; `ouverte, toutes les 5 s` ; `garage caché, plus de minuterie et porte fermée`.
- [ ] **Step 2:** `npx vitest run src/app/garage-door.test.ts` — Expected: FAIL.
- [ ] **Step 3:** `setVisible`, branché dans `sync()` de `garage-kit`.
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5:** les noms s'affichent porte fermée ; point vert en CSS pour qui ne roule pas ; noms cachés dès qu'un panneau du garage est ouvert (`panels.open`), pendant la carte et pendant un départ.
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test` — Expected: tout passe.
- [ ] **Step 7: Commit** `feat(garage): les amis nommés sans rien toucher`

### Task 5: L'enseigne

**Files:** Modify `src/domain/garage/name-places.ts` (+test), `src/ui/home/garage-visitors-view.ts`, `src/ui/home/home.css`, `src/ui/calendar/calendar.css`, `src/composition/calendar.ts`, `calendar-kit.ts`, `wiring.ts`, `garage-kit.ts`.

**Interfaces:**
- Consumes: `signEvent`, `signContent`, `DoorSign`.
- Produces: `NameOptions.avoid?: readonly Rect[]` (obstacles fixes) ; `w.calendar.sign(): DoorSign | undefined` et `w.calendar.enter(id: string): void` ; `VisitorsActions.sign(s: DoorSign)` ; `GarageVisitorsView.setSign(s: DoorSign | undefined)`.

L'enseigne est un bouton (`.garage-sign`) posé en haut et au milieu de l'ouverture de la porte (`view.rects().door`), et non une texture 3D : elle reste lisible et se touche. Titre sur une ligne coupée par « … », initiales en pastilles ; salle ouverte : fond orange. Elle se cache avec les noms (tâche 4) et ne sort jamais de l'écran.

- [ ] **Step 1: Write the failing test** dans `name-places.test.ts`, aux quatre largeurs : `les noms évitent l'enseigne` (trois noms voulus sous un rectangle `avoid` : aucun chevauchement avec lui ni entre eux, aucun au-dessus de `minTop`).
- [ ] **Step 2:** `npx vitest run src/domain/garage` — Expected: FAIL.
- [ ] **Step 3:** `avoid` dans `placeNames` (déjà « pris » avant le premier nom).
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5:** l'enseigne et son branchement : `calendar-kit` calcule `sign()` depuis `book.events` et appelle `changed()` à chaque lecture et toutes les 15 s ; touchée, `open` entre (`enter`, qui dit ses refus dans le panneau), sinon la porte s'ouvre comme au toucher ; `.cal-room` cachée au garage en 3D (`data-garage='ready'`, hors ancien menu).
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test && npm run build && npm run budget` — Expected: tout passe, JS au lancement sous 167 Kio.
- [ ] **Step 7:** skill `design-iteratif` : captures du garage à 844 × 390 puis 1280 × 800, avec enseigne ordinaire, salle ouverte et panneau ouvert, amis factices du développement et faux rendez-vous du scénario `calendar`.
- [ ] **Step 8: Commit** `feat(garage): l'enseigne du prochain rendez-vous`

### Task 6: Scénarios, nouveauté, docs, PR

**Files:** Modify `tools/e2e/scenarios/garage.cjs`, `calendar.cjs`, `impact.cjs` (si ses chemins l'exigent), `tools/e2e/README.md`, `docs/design/accueil-garage.md`, `docs/superpowers/specs/2026-12-23-calendrier-design.md`, `src/domain/whatsnew/catalog/2026-12-23-calendrier-garage.ts` ; create `src/domain/whatsnew/catalog/2026-12-24-porte-qui-est-la.ts`.

- [ ] **Step 1: `garage.cjs`** : au repos, `visitors` = `Léa▸,Marc▸,Zoé`, sans recouvrement ; porte touchée → panneau, trois tuiles, « Rejoindre » pour deux ; nom touché → panneau, aucun départ ; Échap → fermé, focus à la porte ; vestiaire ouvert → aucun nom ni enseigne visible ; les étapes « annuler » et « départ » rejoignent par la tuile.
- [ ] **Step 2: `calendar.cjs`** : le faux serveur donne `friend: true` à `e-lea` ; au garage, l'enseigne « Salle ouverte · Rejoindre » est là, la pastille `.cal-room` non ; la toucher sans trainer dit la raison dans le panneau ; salle ouverte retirée, l'enseigne porte « Demain · 18:30 Sweet spot » et tient dans l'écran ; le panneau ne montre aucune de mes séances ; « Rouler » sur ma séance prévue se vérifie en ancien menu, par la pastille « Calendrier » ; visiteur : pas d'enseigne, le panneau dit de relier son compte.
- [ ] **Step 3:** nouveauté « La porte dit qui est là » (`new`, cible l'accueil) : « Les amis en ligne sont nommés à la porte de ton garage, ton prochain rendez-vous y est pendu, et un toucher ouvre tout pour les rejoindre. » Réécrire l'entrée « Tes rendez-vous à la porte » : « Touche la porte du garage : tes prochains rendez-vous sont là, avec de quoi en programmer un avec d’autres. »
- [ ] **Step 4:** docs : la porte dans `accueil-garage.md`, « au garage, sans mes séances » dans la spec du calendrier.
- [ ] **Step 5:** `npm run typecheck && npm run lint && npm test && npm run build && npm run budget && npx vitest run src/domain/whatsnew` — Expected: tout passe.
- [ ] **Step 6:** commit, pousser, ouvrir la PR avec `.github/pull_request_template.md`, joindre les captures, et suivre la CI des cinq profils.
