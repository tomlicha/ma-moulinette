# Sorties au mur, lot 4 : partir tout de suite — plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** au mur, « Quand » offre « Dans 5 min » et « Dans 10 min ».

**Architecture:** un seul délai minimum pour tous les rendez-vous, abaissé à 5 minutes (`shared/protocol/events.ts`, vérifié par le serveur) ; le brouillon de « Proposer » porte `in:5` / `in:10` à la place d'un jour, et l'heure se calcule à l'envoi.

**Tech Stack:** TypeScript, Worker Cloudflare (`src/server/events.ts`), Vitest ; e2e Playwright joués par la CI.

**Spec:** [docs/superpowers/specs/2026-12-30-sorties-au-mur-design.md](../specs/2026-12-30-sorties-au-mur-design.md) (lot 4, confirmé par Tom le 31 décembre)

## Global Constraints

- « « Quand » offre aussi « Dans 5 min » et « Dans 10 min » » ; « ces sorties sont des rendez-vous comme les autres (affiche, invitations, enseigne), en abaissant côté serveur le délai minimum de 30 minutes. »
- « Les séances créées dans « Rouler avec d'autres » continuent d'exister ; elles ne sont pas au mur. »
- Couches `shared < domain < infra < app < ui, render` ; rien dans `src/main.ts` ; cibles de 44 px ; textes en français, le coureur est tutoyé.

## Décisions de ce plan

- Un seul délai pour tout le monde : une heure tapée à la main peut aussi tomber dans 5 minutes (au mur comme au panneau).
- L'heure de « Dans 5 min » se compte à l'envoi, arrondie à la minute qui suit.
- Le serveur tolère 2 minutes (horloge du téléphone, temps de l'envoi) : il refuse sous 3 minutes.
- Le panneau de l'ancien menu garde ses deux cases, sans les raccourcis (spec : « Ce qui ne change pas »).
- « Proposer » s'ouvre toujours dans une heure environ.

## Review Focus

- Choisir « Dans 5 min », attendre, puis envoyer : la sortie part, l'heure est comptée à l'envoi.
- Repasser de « Dans 5 min » à un jour : l'heure tapée avant est toujours là.
- « Dans 10 min » à 23 h 55 : la sortie tombe le lendemain, sans erreur.
- La sortie prise a sa salle ouverte aussitôt : « Entrer » (ou « Brancher ») et « Annuler » sont là.
- Une page restée sur l'ancienne version, ou un serveur pas encore à jour : un refus se dit, rien ne se perd.

---

### Task 1: Le délai

**Files:** Modify `src/shared/protocol/events.ts`, `src/server/events.ts`, `src/ui/calendar/calendar-model.ts` ; tests `worker/event-store.test.ts`, `src/ui/calendar/calendar-model.test.ts`, `src/domain/group/plan-days.test.ts`, `src/composition/plan-ride.test.ts`.

**Interfaces:** Produces: `MIN_AHEAD_MS = 5 * 60_000`.

- [ ] Tests (RED) : le serveur prend `NOW + 5 min` et `NOW + 3 min`, refuse `NOW + 3 min - 1 s` ; `startError` à 4 min : « Choisis une heure au moins 5 minutes à l’avance. » ; `planDays` à 23 h 56 commence demain.
- [ ] FAIL → code → PASS, commit.

### Task 2: « Dans 5 min », « Dans 10 min »

**Files:** Modify `src/domain/group/plan-days.ts`, `src/composition/plan-ride.ts`, `src/ui/calendar/plan-model.ts`, `calendar-model.ts`, `plan-bar-view.ts`, `src/composition/wall-forms.ts`, `src/app/wall-plan.ts` (commentaire de `date`).

**Interfaces:** Produces: `soonStart(value: string, now: number): number | undefined` et `SOON_VALUES = ['in:5', 'in:10']` (domain) ; `dayOptions` met les raccourcis en tête ; `previewTexts(...).when` vaut « Dans 5 min » ; `planHint(workoutValue, soon?)` commence alors par « La salle ouvre tout de suite. ».

- [ ] Tests (RED) : `soonStart('in:5', 12:00:20)` → 12:06:00 ; `soonStart('2027-01-09', …)` → `undefined` ; `planRide` avec `date: 'in:10'` envoie `startAt` = maintenant + 10 min quelle que soit `time` ; options, aperçu, aide.
- [ ] FAIL → code (la case « Heure » est cachée quand un raccourci est choisi) → PASS, commit.

### Task 3: Scénario, apparence, nouveauté

**Files:** Modify `tools/e2e/scenarios/calendar.cjs`, les deux specs. Create `src/domain/whatsnew/catalog/2026-12-31-partir-tout-de-suite.ts`.

- [ ] Scénario : « Dans 5 min » cache l'heure, l'aide et l'aperçu le disent, « Afficher » envoie un départ à 5–7 min, la barre montre la salle ouverte ; les rangs de « Jour » décalés de 2.
- [ ] Regarder la barre « Proposer » à 844 × 390 avec « Dans 10 min » ; corriger.
- [ ] `npx tsc --noEmit && npm run lint && npx vitest run && npm run build && npm run budget`, nouveauté, commit.
