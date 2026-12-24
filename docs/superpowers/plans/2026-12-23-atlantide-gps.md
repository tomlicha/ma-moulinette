# Trace GPS sur l'Atlantide : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, tâche par tâche.

**Goal:** chaque seconde enregistrée porte sa latitude et sa longitude, garage à 34°05′ N, 30°15′ O.

**Architecture:** une projection pure dans `domain/course`, la position portée par l'enregistreur (`Sample`), encodée en semicercles dans le FIT ; la composition donne à l'export la place du trajet (`journey.pointAt`).

**Spec:** `docs/superpowers/specs/2026-12-23-atlantide-gps-design.md`

## Global Constraints

- Garage = point (0, 0) du monde = 34°05′ N, 30°15′ O ; x vers l'est, z vers le sud, 1 m = 1 m.
- Vélo et course ; aucun réglage ; rien dans `main.ts` ; e2e sur la CI seulement.

## Review Focus

- Trajet déplacé (départ de groupe) : aucun échantillon ne garde l'ancienne position (test tâche 2).
- Échantillon sans vue du trajet (séance sans sortie) : pas de position, pas de (0, 0) inventé (test tâche 2).
- Distance enregistrée différente de la distance du trajet : la position vient du trajet (tâche 3).
- Course à pied : même trace (test tâche 3).
- Loin du garage (Tremblant) : la projection reste juste à 30 km (test tâche 1).

### Task 1: Projection
**Files:** créer `src/domain/course/geo.ts`, `geo.test.ts`.
**Produces:** `GARAGE_GEO`, `geoAt(x: number, z: number): { latitudeDeg: number; longitudeDeg: number }`.
- [ ] test (origine, 1 km est, 1 km nord, 30 km), échec, code, succès, commit

### Task 2: Enregistreur et FIT
**Files:** `src/infra/export/{recorder,fit-activity}.ts`, `export.test.ts`.
**Produces:** `Sample.latitudeDeg?`, `Sample.longitudeDeg?` ; champs FIT `positionLat`, `positionLong`.
- [ ] tests (encodé puis relu ; absent ; déplacé), échec, code, succès, commit

### Task 3: Branchement
**Files:** `src/app/ride-export.ts` (+ test), `src/composition/{ride,run}.ts`.
**Produces:** `onRide(s, at: { x, z })`, `onRun(s, at: { x, z }, measuredPowerW?)`.
- [ ] tests vélo et course, échec, code, `tsc`, succès, commit

### Task 4: Nouveauté, e2e, PR
**Files:** `src/domain/whatsnew/catalog/2026-12-23-trace-atlantide.ts`, `tools/e2e/scenarios/lastride.cjs`, `tools/e2e/impact.cjs`, `tools/e2e/README.md`.
- [ ] `lastride` relit le FIT sauvegardé : chaque point dans l'océan autour du garage
- [ ] `npm test`, lint, `tsc` ; pousser ; PR vers `main`
