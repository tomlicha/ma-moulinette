# Calendrier des rendez-vous : plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (exécution en ligne, dans la session qui a écrit le plan).

**Goal:** voir ses séances prévues et les séances de groupe programmées, en programmer une et s'y retrouver à l'heure.

**Architecture:** les rendez-vous vivent en base D1 (`/api/events`). La salle d'attente en direct (lot 1) s'ouvre 10 min avant : le Durable Object relit le rendez-vous en base et ouvre un groupe marqué `eventId`. Côté page, un panneau chargé à part réunit rendez-vous et séances prévues, ouvert depuis un calendrier au mur du garage.

**Tech Stack:** TypeScript, Cloudflare Worker et D1, Vite, three.js, Vitest, Playwright.

**Spec:** [2026-12-23-calendrier-design.md](../specs/2026-12-23-calendrier-design.md)

## Global Constraints

- Programmer : de 30 min à 60 jours d'avance ; 10 rendez-vous à venir au plus par coureur ; 30 inscrits au plus ; séance à vélo ; visible par tous (défaut) ou mes amis.
- La salle ouvre 10 min avant et le reste tant que la séance dure ; départ à l'heure annoncée, sans « Partir maintenant » ; le créateur reprend la main s'il arrive avant le départ.
- Compte à nom validé pour voir les rendez-vous, programmer, s'inscrire. FTP et masse du créateur : jamais dans la liste.
- Migration `0023` (la spec disait `0022`, prise depuis par `user_last_ride`), additive, cascade sur `users`.
- Protocole version 5. Budget de lancement inchangé : panneau et règles chargés à part. Rien dans `main.ts`.
- Cinq profils de test ; scénario `calendar` ; e2e sur la CI seulement.

## Review Focus

- Deux inscrits qui ouvrent la même salle au même instant : un seul groupe (test `room-events`).
- Coureur parti de la salle pendant la lecture en base : aucun groupe fantôme (test `room-events`).
- Ami retiré après inscription : le rendez-vous « amis » disparaît pour lui (test `event-store`).
- Passage à l'heure d'été et jour local : la liste se groupe par jour local du coureur (test `calendar-days`).
- Base indisponible ou sans Worker : le calendrier montre mes séances seules, sans erreur (test `events-book`).

---

### Task 1 : règles pures des rendez-vous
`src/shared/protocol/events.ts` (types, limites, `EVENTS_PATH`, `roomOpen`), `src/domain/group/calendar.ts` (`calendarDays`, `wallSummary`), `src/domain/group/ics.ts` (`icsOf`). Tests à côté.

### Task 2 : serveur
`worker/migrations/0023_group_events.sql`, `src/server/events.ts` (`EventStore`, `createEvents`), `worker/event-store.ts` (`createD1EventStore`, `roomEventOf`), branchement dans `worker/app.ts`. Tests : droits, limites, visibilité, vrai SQL.

### Task 3 : salle
Protocole 5 (`groupOpen { eventId }`, `eventCancelled { eventId }`, `GroupState.eventId`, raisons `early` et `cancelled`), `Groups.openEvent`, `Room` avec lecture injectée, `WorldRoom` avec `env.DB`. Tests `room-events`.

### Task 4 : page, données
`src/infra/net/events.ts`, `src/app/events-book.ts` (`EventsBook`), `GroupSession.open(eventId)`, `WorldClient.openGroup`. Tests à côté.

### Task 5 : panneau « À venir »
`src/ui/calendar/` (modèle testé et vue), `src/composition/calendar.ts` et `calendar-kit.ts`, « Salle ouverte · 18:30 » sur l'accueil, bouton sans scène 3D.

### Task 6 : calendrier au mur du garage
Objet `calendar` de `domain/garage/layout.ts`, texture, bouton, pastille ; itérations visuelles (skill `design-iteratif`).

### Task 7 : scénario, nouveautés, docs, confidentialité
`tools/e2e/scenarios/calendar.cjs`, `impact.cjs`, deux entrées de nouveauté, `docs/design/groupe.md`, `public/confidentialite.html`. PR, puis e2e sur la CI.
