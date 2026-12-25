# Garage, lot 3 « Inviter » : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** depuis la porte du garage, on invite un ami en ligne à un de ses rendez-vous ; l'invité le voit sur son enseigne et répond « J'y serai ».

**Architecture:** une table `event_invites` et un geste de plus sur `/api/events`. Côté page, `app/invite-flow.ts` tient « qui j'invite, à quoi », le panneau « Avec les amis » gagne un écran « Inviter » (`ui/calendar/invite-view.ts`), et l'enseigne dit qui invite.

**Tech Stack:** TypeScript, Cloudflare D1, Vitest, scénarios Playwright (`tools/e2e`).

**Spec:** [docs/superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md](../specs/2026-12-24-garage-tableau-porte-amis-design.md). Lot 3 seulement (lots 1 et 2 fusionnés).

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; une classe par responsabilité, dépendances injectées, un test à côté ; le branchement va dans `src/composition/`.
- Droits (spec) : « On n'invite que ses amis (ceux qu'on a ajoutés). Tout inscrit peut inviter à un rendez-vous public ; à un rendez-vous « mes amis », seul son créateur, pour que l'invité puisse le voir. »
- Textes : « Inviter », « Inviter Zoé » (titre), « Léa t’invite », « J’y serai », « + Programmer une séance à plusieurs ». Sur la tuile, « en sortie » propose « Rejoindre », « en ligne » propose « Inviter ».
- Tournures sans genre ; tutoiement, sans jargon ; noms venus d'autres coureurs en `textContent`.
- Sans compte, ou nom pas validé : ni « Inviter » ni enseigne.
- Migration additive seulement (`0024`), effacée avec le compte ; `public/confidentialite.html` à jour dans la même PR.
- D1 refuse plus de 100 paramètres liés par requête : une liste d'ids se passe en un seul paramètre (`json_each`).
- Cinq profils (desktop, mac, pixel9, iphone13, ipad) ; iPhone 844 × 390 plein écran ; cibles d'au moins 44 px. Les e2e se jouent sur la CI, jamais en local.
- Budget de lancement (`npm run budget`) : JS à 166,3 Kio sur 167. Tout ce lot reste dans les morceaux chargés à part.
- Chaque commit finit par les lignes `Co-Authored-By` et `Claude-Session` de la session.

**Hors sujet (spec) :** notifications, amis hors ligne. Aussi : refuser une invitation (pas de bouton « Non merci »), inviter depuis la liste des rendez-vous.

## Review Focus

1. Rendez-vous annulé ou fini entre l'ouverture de « Inviter » et le toucher : le panneau le dit et la liste se relit (tâches 1 et 3).
2. « Programmer » depuis « Inviter », rendez-vous pris mais invitation refusée : il reste, et le mot dit que seule l'invitation a manqué (tâche 3).
3. Panneau refermé sur l'écran « Inviter » : rouvert, il montre les amis, pas une invitation en cours (tâche 4).
4. « J'y serai » puis « Je n'y serai plus » : l'invitation ne revient pas à la porte (tâche 1).
5. Nom d'invitant très long à 844 × 390 : l'enseigne le coupe et reste dans l'écran (tâche 5).

**Avant de commencer :** branche `claude/garage-lot3-inviter` partie de `main` à jour ; `npm ci --ignore-scripts`. La PR « la barre ta sortie » (tomlicha/ma-moulinette#312) touche les mêmes fichiers du garage (`garage-kit.ts`, `calendar.css`, `garage.cjs`) : si elle est fusionnée avant, partir d'après elle ; sinon, rebaser quand elle passe et refaire les captures.

---

### Task 1: Le serveur range les invitations

**Files:** Create `worker/migrations/0024_event_invites.sql` ; modify `src/shared/protocol/events.ts`, `src/infra/net/events-protocol.ts`, `src/server/events.ts`, `worker/event-store.ts` ; test `worker/event-store.test.ts`, `worker/account-store.test.ts`.

**Interfaces:**
- Produces: `MAX_INVITED = 30` (invitations d'un même coureur à un même rendez-vous).
- `GroupEvent` gagne `invitedBy?: string` (le nom de qui m'a invité en premier), `asked: string[]` (comptes que j'ai invités), `going: string[]` (mes amis inscrits).
- `POST /api/events { invite: { id: string; userId: string } }` → `{ events }`.
- `EventStore.hasFriend(userId, friendId): Promise<boolean>` (ami ajouté, nom validé) ; `EventStore.invite(id, userId, inviterId, max, now): Promise<boolean>` (`false` : limite atteinte ; vrai si déjà invité par moi).

```sql
CREATE TABLE IF NOT EXISTS event_invites (
  event_id   TEXT    NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  user_id    TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  inviter_id TEXT    NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  invited_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, user_id, inviter_id)
);
CREATE INDEX IF NOT EXISTS event_invites_user ON event_invites (user_id);
```

Refus, dans cet ordre : `400 invalid_request` (ids mal formés, soi-même) ; `404 unknown_event` ; `409 cancelled` ; `409 over` ; `403 not_allowed` (ni le créateur, ni un inscrit d'un rendez-vous public) ; `409 not_friend` ; si l'invité est déjà inscrit, succès sans rien écrire ; `409 full` ; `409 invites_full`. `leave` efface aussi les invitations de qui part.

- [ ] **Step 1: Write the failing tests** (la base du test charge aussi `0024`) :
  - `le créateur invite un ami : l'invité lit invitedBy, le créateur lit asked` ; deux envois → une seule ligne, `asked` = `['lea']`.
  - `un inscrit invite à un rendez-vous public, pas à un « mes amis »` (`403 not_allowed`) ; un non-inscrit : `403`.
  - `on n'invite que ses amis` (`409 not_friend`) ; soi-même : `400`.
  - `un ami invité à un rendez-vous « mes amis » le voit` (`visibility: 'friends'`, `invitedBy` présent).
  - `annulé, fini, complet : refusés` (`cancelled`, `over`, `full`) ; la 31e invitation d'un même coureur : `invites_full`, celle d'un autre inscrit passe.
  - `going : mes amis inscrits, et eux seuls`.
  - `partir efface l'invitation` : invité, `join`, `leave` → plus de `invitedBy`.
  - `plus de 100 rendez-vous : aucune requête ne lie plus de 100 paramètres` : un `D1Database` dont `bind` jette au-delà de 100 valeurs ; 101 rendez-vous ; `listFor` en rend 101.
  - `account-store.test.ts` : `inviter_id` ajouté à `ACCOUNT_COLUMNS`.
- [ ] **Step 2:** `npx vitest run worker/event-store.test.ts worker/account-store.test.ts` — Expected: FAIL (migration et geste absents ; le test des 100 paramètres tombe sur la requête des inscrits).
- [ ] **Step 3:** les implémenter. `invitedBy` : sous-requête dans le `SELECT` commun ; inscrits et `asked` : `event_id IN (SELECT value FROM json_each(?))`. Compléter l'en-tête de `src/server/events.ts`.
- [ ] **Step 4:** même commande, puis `npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(rendez-vous): inviter un ami, côté serveur`

### Task 2: La page lit et dit les invitations

**Files:** Modify `src/infra/net/events.ts`, `src/domain/group/calendar.ts`, `src/ui/calendar/calendar-model.ts` ; tests à côté.

**Interfaces:**
- Consumes: les champs de la tâche 1.
- Produces:
  - `EventChange` gagne `{ invite: { id: string; userId: string } }` ; `EventsFailure` gagne `'not_allowed' | 'not_friend' | 'invites_full'`.
  - `invitable<E extends Dated & { mine: boolean; visibility: EventVisibility }>(events: readonly E[], now: number): E[]` : ni annulés ni finis, les miens et les publics où je suis inscrit, le plus proche d'abord.
  - `signEvent` retient aussi les rendez-vous où `invitedBy` existe (même règle de choix : salle ouverte des miens, sinon le plus proche).
  - `DoorSign.from?: string` : `invitedBy` tant que je ne suis pas inscrit.

Mots des refus : `not_allowed` « Tu ne peux pas inviter à ce rendez-vous. » ; `not_friend` « Tu ne peux inviter que tes amis. » ; `invites_full` « Tu as déjà envoyé 30 invitations pour ce rendez-vous. ».

- [ ] **Step 1: Write the failing tests** :
  - `lit les invitations` ; `une réponse sans ces champs donne asked et going vides`.
  - `signEvent` : `retient une invitation d'un coureur que je n'ai pas ajouté`.
  - `invitable` : garde le mien et le public rejoint ; écarte « mes amis » d'un autre, le non-rejoint, l'annulé, le fini.
  - `signContent` : `from` = `Léa` pour une invitation sans réponse, absent une fois inscrit.
  - `failureText` des trois refus.
- [ ] **Step 2:** `npx vitest run src/infra/net src/domain/group src/ui/calendar` — Expected: FAIL.
- [ ] **Step 3:** les implémenter.
- [ ] **Step 4:** même commande, puis `npm run typecheck` — Expected: PASS.
- [ ] **Step 5: Commit** `feat(calendrier): les invitations, côté page`

### Task 3: Qui j'invite, à quoi

**Files:** Create `src/app/invite-flow.ts`, `src/app/invite-flow.test.ts`.

**Interfaces:**
- Consumes: `invitable`, `EventChange`, `NewEventFields`, `MAX_REGISTERED`.
- Produces:

```ts
export interface Guest { uid: string; name: string }
export type InviteState = 'ask' | 'asked' | 'going' | 'full';
export interface InviteChoice { event: GroupEvent; state: InviteState }
export type InviteResult = { ok: true } | { ok: false; reason: EventsFailure };
export interface InviteBook { readonly events: readonly GroupEvent[]; change(c: EventChange): Promise<InviteResult> }
export class InviteFlow {
  constructor(book: InviteBook);
  get guest(): Guest | undefined;
  start(guest: Guest): void;
  stop(): void;
  choices(now: number): InviteChoice[];
  send(eventId: string): Promise<InviteResult>;
  create(fields: NewEventFields): Promise<{ ok: true; invited: InviteResult } | { ok: false; reason: EventsFailure }>;
}
```

`state` : `going`, puis `asked`, puis `full`, sinon `ask`. `create` programme, repère le rendez-vous à moi qui n'existait pas avant, puis y invite.

- [ ] **Step 1: Write the failing tests** :
  - `propose mes rendez-vous, avec l'état de chacun` (les quatre états).
  - `envoie l'invitation à la personne choisie` ; sans personne choisie, rien ne part.
  - `rend le refus du serveur` (`cancelled`).
  - `programme puis invite au nouveau rendez-vous` (deux changements, dans l'ordre).
  - `programmation refusée : pas d'invitation` ; `invitation refusée : ok, invited porte la raison`.
  - `invite la personne choisie au départ, même si stop() tombe pendant l'envoi`.
- [ ] **Step 2:** `npx vitest run src/app/invite-flow.test.ts` — Expected: FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5: Commit** `feat(rendez-vous): le parcours d'invitation`

### Task 4: « Inviter » dans le panneau

**Files:** Create `src/ui/calendar/invite-view.ts` ; modify `src/domain/garage/visitors.ts`, `src/ui/calendar/calendar-model.ts` (+test), `calendar-panel.ts`, `calendar.css`, `src/composition/calendar-kit.ts`, `online.ts`.

**Interfaces:**
- Consumes: `InviteFlow`, `InviteChoice`, `Guest`.
- Produces:
  - `Visitor.uid?: string` (les coureurs de la salle l'ont déjà ; les amis factices du développement en reçoivent un).
  - `panelScreen` gagne `inviting?: string` et l'écran `'invite'`, titre « Inviter {nom} », avec « Retour » ; la programmation passe devant et revient à lui.
  - `CalendarView.friends.canInvite: boolean` (= `book.canPlan`) et `CalendarView.invite?: { name: string; choices: readonly InviteChoice[] }`.
  - `CalendarActions.invite(guest)`, `.send(eventId)`, `.leaveInvite()`.
  - Dans `calendar-model` : `interface InviteRow { id: string; when: string; name: string; course: string; label: string; disabled: boolean; aria: string }` et `inviteRows(choices: readonly InviteChoice[], guest: string, today: string, courseName: (id: string) => string): InviteRow[]`.
  - `renderInvites(host: HTMLElement, rows: readonly InviteRow[], send: (eventId: string) => void): void` : ne fait qu'écrire les lignes, en `textContent`.

Une ligne par rendez-vous : jour et heure, séance, parcours ; à droite « Inviter », « ✓ Invitation envoyée », « ✓ Y sera déjà » ou « Complet ». Aucun : « Aucun rendez-vous à proposer. » au-dessus de « + Programmer une séance à plusieurs ». Dans « Rendez-vous », une invitation sans réponse porte l'étiquette « Léa t’invite ».

- [ ] **Step 1: Write the failing tests** dans `calendar-model.test.ts` (pas de DOM dans les tests unitaires : la vue se vérifie en scénario) : `panelScreen` (écran, titre, retour) ; `inviteRows` (les quatre états, `disabled` sauf `ask`, `when` « Demain · 18:30 », `aria` « Inviter Zoé : Sweet spot, Demain · 18:30 »).
- [ ] **Step 2:** `npx vitest run src/ui/calendar` — Expected: FAIL.
- [ ] **Step 3:** les implémenter. La tuile d'un ami qui ne roule pas reçoit « Inviter » (`aria-label` « Inviter Zoé ») quand `canInvite` et `uid`.
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5:** branchement dans `calendar-kit` : un `InviteFlow` sur `book` ; le formulaire envoie par `flow.create` quand on invite (invitation manquée : « Rendez-vous programmé, mais pas l’invitation : … ») ; `stop()` quand le panneau se ferme ou qu'on quitte l'écran ; le focus suit (entrée : « Retour » ; sortie : la tuile).
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test` — Expected: tout passe.
- [ ] **Step 7: Commit** `feat(garage): inviter un ami depuis la porte`

### Task 5: L'enseigne dit qui invite

**Files:** Modify `src/ui/calendar/calendar-model.ts` (+test), `src/ui/home/garage-visitors-view.ts`, `src/ui/home/garage-door.css`.

**Interfaces:**
- Consumes: `DoorSign.from`.
- Produces: `signLabel(s: DoorSign): string` (calendar-model), l'`aria-label` de l'enseigne, sorti de la vue.

Avec `from`, la ligne des initiales laisse sa place à « Léa t’invite » (une ligne, coupée par « … »), l'enseigne garde sa hauteur ; `aria-label` : « Léa t’invite · Demain · 18:30 Sweet spot ».

- [ ] **Step 1: Write the failing test** : `signLabel` dit « Léa t’invite · Demain · 18:30 Sweet spot » ; sans invitation et salle ouverte, les mots d'aujourd'hui ne changent pas.
- [ ] **Step 2:** `npx vitest run src/ui/calendar` — Expected: FAIL.
- [ ] **Step 3:** implémenter.
- [ ] **Step 4:** même commande — Expected: PASS.
- [ ] **Step 5:** skill `design-iteratif` à 844 × 390 puis 1280 × 800 : tuiles avec « Inviter », écran « Inviter » (les quatre états), enseigne avec un nom long, étiquette dans « Rendez-vous ».
- [ ] **Step 6:** `npm run typecheck && npm run lint && npm test && npm run build && npm run budget` — Expected: tout passe, JS au lancement sous 167 Kio.
- [ ] **Step 7: Commit** `feat(garage): l'enseigne dit qui t'invite`

### Task 6: Scénarios, confidentialité, nouveauté, PR

**Files:** Modify `tools/e2e/scenarios/calendar.cjs`, `garage.cjs` (si les tuiles changent son attendu), `tools/e2e/impact.cjs`, `tools/e2e/README.md`, `public/confidentialite.html`, la spec (section « Inviter ») ; create `src/domain/whatsnew/catalog/AAAA-MM-JJ-invite-un-ami.ts` (date du jour).

- [ ] **Step 1: `calendar.cjs`**, faux serveur : `friends` rend Zoé (`u-zoe`), la salle la donne en ligne sans rouler (`welcome` et `who`), `invite` remplit `asked`. Scénario « inviter » : tuile Zoé → « Inviter » → titre « Inviter Zoé » → envoi `{ invite: { id: 'e-open', userId: 'u-zoe' } }` → « Invitation envoyée » ; « Programmer » depuis cet écran → deux envois, `create` puis `invite` du nouveau ; fermer et rouvrir → « Avec les amis ».
- [ ] **Step 2: `calendar.cjs`**, côté invité : un rendez-vous avec `invitedBy: 'Marc'` → enseigne « Marc t’invite · Demain · 18:30 Sweet spot », dans l'écran ; touchée → « Rendez-vous » avec l'étiquette ; « J’y serai » → envoi `join`, étiquette et « t’invite » disparus.
- [ ] **Step 3:** `impact.cjs` : `src/app/invite-flow.ts` sous `calendar`.
- [ ] **Step 4:** confidentialité : les invitations (qui invite qui, à quel rendez-vous) dans ce qui est gardé ; « la personne invitée voit ton nom affiché et le rendez-vous » ; les invitations dans ce qu'efface la suppression du compte.
- [ ] **Step 5:** nouveauté (`new`, cible l'accueil) « Invite un ami » : « Invite un ami en ligne à ton rendez-vous : ton nom et l’heure s’affichent à la porte de son garage, où un toucher suffit pour répondre. »
- [ ] **Step 6:** spec : ajouter sous « Inviter » les règles décidées ici (30 invitations par personne et par rendez-vous ; partir efface l'invitation ; pas de refus).
- [ ] **Step 7:** `npm run typecheck && npm run lint && npm test && npm run build && npm run budget && npx vitest run src/domain/whatsnew` — Expected: tout passe.
- [ ] **Step 8:** commit, pousser, ouvrir la PR avec `.github/pull_request_template.md`, joindre les captures, suivre la CI des cinq profils. La migration `0024` s'applique à la base des aperçus dès la poussée, à la production à la fusion.
