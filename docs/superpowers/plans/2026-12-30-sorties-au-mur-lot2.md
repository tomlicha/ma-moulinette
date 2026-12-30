# Sorties au mur, lot 2 : proposer et inviter — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** « Proposer une sortie » et « Inviter » se font au mur du garage, sans ouvrir le panneau.

**Architecture:** deux états sans DOM (`app/wall-plan.ts`, `app/wall-invite.ts`), deux Vues de barre (`ui/calendar/`), branchées dans `composition/`. La création et l'invitation réutilisent `InviteFlow` ; le panneau du calendrier garde son formulaire pour l'ancien menu et le garage sans 3D.

**Tech Stack:** TypeScript, Vite, Vitest ; e2e Playwright joués par la CI.

**Spec:** [docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md](../specs/2026-12-30-sorties-au-mur-design.md) (lot 2)

## Global Constraints

- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts`.
- Une Vue affiche et signale ; aucune règle métier.
- Mêmes limites que le formulaire d'aujourd'hui : départ au moins 30 min et au plus 60 jours à l'avance ; nom coupé à 80, description à 400.
- Les cases partent du choix de l'accueil, dans une heure environ (au quart d'heure), « Tout le monde ».
- « Inviter » montre tous mes amis (`/api/friends`) : « Inviter », « Invitation envoyée », « Y sera déjà », « Complet ».
- Cibles de 44 px au moins ; champs en 16 px au moins (sinon iPhone zoome) ; rien au lancement (tout est dans le morceau du calendrier).
- Textes en français, le coureur est tutoyé.

## Décisions de ce plan (la spec les laisse à la construction)

- « Quand » : un choix du jour (« Aujourd’hui », « Demain », « Sam. 2 »…) et une heure : plus étroit qu'un champ date sur téléphone.
- Au-dessus de la barre « Proposer » : la phrase d'aide du formulaire (salle 10 min avant, allure du groupe) ; une erreur la remplace.
- « Inviter » sur une sortie : la barre devient la rangée de tous mes amis, avec leur état.
- « Inviter » sur un nom à la porte : on choisit ensuite l'affiche ; la barre dit « Inviter Zoé », et « Proposer » l'invitera dans la foulée.
- Échap revient à la barre des sorties avant de fermer le mur.

## Review Focus

- L'heure passe pendant qu'on remplit : « Afficher » sur un départ devenu trop proche dit pourquoi, et garde les choix.
- La liste se relit toutes les 15 s : les cases ne sont pas réécrites sous le doigt.
- Deux touchers sur « Afficher » ou sur un ami : un seul envoi.
- Liste d'amis injoignable : on le dit, sans « aucun ami ».
- La sortie qu'on invite est annulée ou quitte la liste pendant qu'on est sur la rangée d'amis : retour à la barre des sorties.

---

### Task 1: Proposer et inviter, partagés avec le panneau

**Files:**
- Create: `src/composition/plan-ride.ts`, `src/composition/plan-ride.test.ts`
- Modify: `src/app/invite-flow.ts`, `src/app/invite-flow.test.ts`, `src/composition/calendar-kit.ts`

**Interfaces:**
- Produces: `inviteState(e: GroupEvent, uid: string): InviteState` ; `InviteFlow.sendTo(eventId: string, guest: Guest): Promise<InviteResult>` ;
  `planRide(deps: PlanRideDeps, form: PlanDraft): Promise<{ ok: true; missed?: EventsFailure } | { ok: false; error: string }>` avec
  `PlanDraft = { date: string; time: string; workoutValue: string; courseId: string; visibility: EventVisibility }` (déclaré dans `app/wall-plan.ts`, tâche 2 : le créer ici).

- [ ] Tests (RED) : `inviteState` rend `going`/`asked`/`full`/`ask` ; `sendTo` envoie `{ invite: { id, userId } }` ; `planRide` refuse un départ à moins de 30 min avec « Choisis une heure au moins 30 minutes à l’avance. » sans rien envoyer, refuse une séance inconnue (« Choisis une séance. »), coupe le nom à 80, envoie `ftpW`/`massKg`, et rend `missed` quand seule l'invitation est refusée.
- [ ] `npx vitest run src/composition/plan-ride.test.ts src/app/invite-flow.test.ts` : FAIL, puis code, puis PASS.
- [ ] `calendar-kit.ts` : `create` passe par `planRide`.
- [ ] Commit `refactor(sorties): programmer une sortie, partagé entre le panneau et le mur`.

### Task 2: L'état de « Proposer »

**Files:**
- Create: `src/app/wall-plan.ts` (complété), `src/app/wall-plan.test.ts`, `src/domain/group/plan-days.ts`, `src/domain/group/plan-days.test.ts`

**Interfaces:**
- Produces: `planDays(now: number): string[]` (jours « AAAA-MM-JJ », du premier où un départ reste possible au 60e) ;
  `class WallPlan { constructor(submit: (d: PlanDraft) => Promise<string | undefined>); get state(): { draft?: PlanDraft; error?: string; sending: boolean }; open(d: PlanDraft): void; set(patch: Partial<PlanDraft>): void; close(): void; send(): Promise<boolean>; onChange(cb): void }`
  (`submit` rend le refus en mots ; `send` rend vrai quand le formulaire s'est refermé sur une sortie prise).

- [ ] Tests (RED) : `set` efface l'erreur ; un refus garde les choix et se dit ; deux `send` de suite n'appellent `submit` qu'une fois ; `close` pendant l'envoi : la réponse ne rouvre rien ; `planDays` commence demain à 23 h 45, compte 60 jours au plus, sans doublon au changement d'heure.
- [ ] `npx vitest run src/app/wall-plan.test.ts src/domain/group/plan-days.test.ts` : FAIL → PASS.
- [ ] Commit.

### Task 3: L'état d'« Inviter »

**Files:**
- Create: `src/app/wall-invite.ts`, `src/app/wall-invite.test.ts`

**Interfaces:**
- Consumes: `InviteFlow`, `inviteState`, `sendTo` (tâche 1).
- Produces: `class WallInvite { constructor(deps: { invites: InviteFlow; book: { readonly events: readonly GroupEvent[] }; friends(): Promise<FriendsResult>; now(): number }); get state(): WallInviteState; openRide(eventId: string): void; openGuest(guest: Guest): void; send(userId: string): Promise<void> /* rangée d'amis */; sendGuest(eventId: string): Promise<void>; close(): void; onChange(cb): void }`
  `WallInviteState = { mode: 'closed' } | { mode: 'ride'; eventId: string; status: 'loading' | 'ok' | 'unavailable'; rows: { id: string; name: string; state: InviteState | 'sending' }[]; failure?: EventsFailure } | { mode: 'guest'; guest: Guest; sending: boolean; failure?: EventsFailure }`.

- [ ] Tests (RED) : `openRide` passe de `loading` à `ok` avec l'état de chaque ami ; liste injoignable → `unavailable` ; la sortie disparue ou annulée → `closed` ; deux `send` au même ami : un envoi ; une réponse d'amis arrivée après `close` est ignorée ; `openGuest` pose `invites.guest`, `close` l'enlève ; un refus se dit.
- [ ] FAIL → PASS, commit.

### Task 4: Les mots

**Files:**
- Create: `src/ui/calendar/plan-model.ts`, `src/ui/calendar/plan-model.test.ts`
- Modify: `src/ui/calendar/wall-model.ts` et son test

**Interfaces:**
- Produces: `dayOptions(days: string[], now): { value: string; label: string }[]` ; `previewTexts(d: PlanDraft, name: string, now): { title; when; badge: 'Ta sortie'; cancelled: false }` ;
  `friendRows(state.rows): { id; label; aria; disabled }[]` ; `guestBar(guest: string, e: GroupEvent | undefined, ctx: { now; courseName; sending }): BarContent` ;
  `BarAct` gagne `'back' | 'send-invite'`, `BarButton` gagne `disabled?: boolean`.

- [ ] Tests (RED) : « Aujourd’hui », « Demain », « Sam. 2 » ; l'aperçu dit « Demain · 18:30 » ; les libellés d'ami (« Inviter », « Invitation envoyée », « Y sera déjà », « Complet », « Envoi… ») et leur nom accessible (« Inviter Marc ») ; `guestBar` : titre « Inviter Zoé », bouton actif seulement quand `ask`, « Tu ne peux pas inviter à ce rendez-vous. » hors des sorties où je peux inviter, « Proposer une sortie » quand il n'y en a aucune, « Retour » toujours.
- [ ] FAIL → PASS, commit.

### Task 5: Les Vues

**Files:**
- Create: `src/ui/calendar/plan-bar-view.ts`, `src/ui/calendar/invite-bar-view.ts`
- Modify: `src/ui/calendar/ride-bar-view.ts` (`disabled`, `back`), `wall-view.ts` (emplacement `{ preview: string }`, non touchable), `wall.css`

**Interfaces:**
- Produces: `PlanBarView(host, { set(patch), send(), back() })`, `render(v?: { draft; days; workouts; courses; hint; error?; sending })`, `focus()` ;
  `InviteBarView(host, { send(id), back() })`, `render(v?: { title; rows; note? })`, `focus()`.

- [ ] Coder les Vues (vérifiées par les scénarios) : contrôles natifs en 16 px, cibles de 44 px, une valeur n'est réécrite que si elle change, le focus gardé d'un rendu à l'autre.
- [ ] `npx tsc --noEmit && npm run lint` : propres. Commit.

### Task 6: Brancher

**Files:**
- Modify: `src/composition/ride-wall.ts`, `src/composition/calendar-kit.ts`
- Create: `src/composition/wall-forms.ts` (les deux barres, leurs états, l'aperçu)

**Interfaces:**
- Produces: `composeWallForms(w, root, host): { plan(guest?): void; invite(to: { eventId: string } | { guest: Guest }): void; view(): 'rides' | 'plan' | 'ride-invite' | 'guest'; preview(): WallPoster | undefined; back(): boolean; reset(): void }`.
  `RideWallHost.panel` disparaît ; `host` reçoit `planRide`, `invites`, `friends`.

- [ ] « Proposer », « Inviter » (sortie), « Inviter » (ami à la porte) ouvrent leur barre ; le 4e emplacement montre l'aperçu ; toucher une autre affiche quitte « Proposer » et la rangée d'amis (pas le choix pour un invité) ; Échap = retour puis fermeture ; fermer le mur remet tout à zéro ; une sortie prise devient l'affiche choisie.
- [ ] `npx tsc --noEmit && npm run lint && npx vitest run && npm run build && npm run budget`. Commit.

### Task 7: Scénarios, apparence, nouveauté

**Files:**
- Modify: `tools/e2e/scenarios/calendar.cjs`, `tools/e2e/impact.cjs`, la spec
- Create: `src/domain/whatsnew/catalog/2026-12-30-proposer-au-mur.ts`

- [ ] Partie « mur » de `calendar.cjs` : « Proposer » remplit les quatre cases, l'aperçu s'affiche, « Afficher » envoie `create` et l'affiche est choisie ; « Inviter » sur la mienne liste les amis et envoie `invite` ; un nom à la porte → affiche → « Inviter » ; Échap revient puis ferme ; rien ne se chevauche, cibles de 44 px, champs de 16 px.
- [ ] Captures à 844 × 390, 915 × 412, 1280 × 800 (skill `design-iteratif`), corrections jusqu'à ce que rien ne choque.
- [ ] Entrée de nouveauté (`improved`), `npx vitest run src/domain/whatsnew`.
- [ ] Commit, push, PR ; la CI joue les scénarios sur les cinq appareils.
