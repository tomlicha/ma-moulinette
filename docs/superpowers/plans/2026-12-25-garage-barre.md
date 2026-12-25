# Garage et menu, lot 1 : la barre « ta sortie »

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**But :** la barre du bas dit le parcours, la séance, l'appareil et la prochaine étape.
**Architecture :** une règle pure (`domain/garage/next-step.ts`) dit l'état de l'appareil et du bouton ; une Vue (`ui/home/trip-bar-view.ts`) l'affiche et signale la case touchée ; `composition/garage.ts` garde la demande tant que le garage se charge, `garage-kit.ts` y répond par le même `pick` que les objets.
**Spec :** [2026-12-25-garage-et-menu-design.md](../specs/2026-12-25-garage-et-menu-design.md)

## Contraintes

- JS au lancement ≤ 167 Kio (166,2 avant), CSS ≤ 30 Kio (29,3 avant).
- L'ancien menu ne change pas : « Rouler » y reste grisé avec sa raison.
- Cibles de 44 px au moins ; iPhone 844 × 390 ; mots du cycliste.

## Points à surveiller

- Home trainer connu mais éteint au lancement : l'état reste « connexion » sans fin. La barre dit « En attente » et « Brancher » reste utilisable ; dans le matériel, « Ajouter » aussi.
- Case touchée avant l'arrivée du garage : la demande s'ouvre dès qu'il est là ; s'il ne vient pas, « Appareils » ou le parcours suivant.
- Pastilles « Salle ouverte » et départ de groupe, en bas à gauche : posées au-dessus de la barre.
- Capteur de foulée seul : la case le nomme, « Courir » est prêt.
- Bascule garage / ancien menu sans rechargement : le bouton suit.

## Tâches

### 1. La prochaine étape
Fichiers : `src/domain/garage/next-step.ts`, `next-step.test.ts`.
Produit : `nextStep(i: StepInput): NextStep` ; `StepInput = { sport, riding, trainer: Link, treadmill: Link, footpod: Link }`, `Link = { state, waiting, name? }` ; `NextStep = { act: 'connect' | 'wait' | 'start' | 'resume', button, device: { label, value, detail, ready } }`.
- [ ] Tests (chaque état, vélo et course) en échec, puis la règle, puis verts.

### 2. La Vue et le bouton
Fichiers : `index.html`, `src/ui/home/trip-bar-view.ts` (+ test de `workoutSlot`), `home-view.ts`, `home.css`, `composition/{wiring,screens,trainer,workout,garage}.ts`.
- [ ] `TripBarView(open: (slot, from) => void)` : `showCourse`, `showWorkout`, `showStep(step | undefined)`.

### 3. Les cases ouvrent les panneaux
Fichiers : `composition/garage-kit.ts`, `ui/home/home-workouts-view.ts`, `ui/home/garage-gear-view.ts`.
- [ ] `pick(spot, opener?)` ; « Ta séance » rend le focus à ce qui l'a ouverte ; un appareil en attente se rajoute.

### 4. Apparence, scénarios, documents
- [ ] Captures 844 × 390, 915 × 412, 1194 × 834, 1280 × 800, fenêtre étroite ; corriger jusqu'à liste vide.
- [ ] `tools/e2e/scenarios/garage.cjs` et `run.cjs` ; pastilles ; `docs/design/accueil-garage.md` ; nouveauté ; budget ; PR.
