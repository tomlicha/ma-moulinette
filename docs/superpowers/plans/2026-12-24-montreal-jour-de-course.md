# Montréal : le jour de course — plan

> Exécution en ligne (superpowers:executing-plans), chaque étape par le test d'abord.

**Spec:** `docs/superpowers/specs/2026-12-24-montreal-jour-de-course-design.md`

1. `crowd.ts` : le public sorti de `velodrome-fete.ts` (`Person`, `SHIRTS`, `crowdMeshes`), sans changement de comportement.
2. `block-letters.ts` : les lettres I, V et l'espace.
3. `race-day-layout.ts` : la zone, et les places (`raceDayPlan(layout)` : barrières, banderoles, public, oriflammes, tentes, ligne ; `raceClearings(layout, r)`). Rien à moins de 4 m d'un axe.
4. `race-day-parts.ts` : les formes (banderole, oriflamme, tente, arche, ligne à damier).
5. `race-day.ts` : `buildRaceDay(layout)` → groupe et `update(x, z)`.
6. `world.ts` : la zone passe dans les places prises (rues, végétation), filtre le décor de Noël ; le groupe suit le cycliste.
7. Captures, budget, Nouveauté, notes, `impact.cjs`, PR.
