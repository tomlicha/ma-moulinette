# Piste d'athlétisme : plan

**Spec :** docs/superpowers/specs/2026-12-24-piste-athletisme-design.md · exécution dans la session, sans sous-agents.

1. `domain/course/athletics-track.ts` (+ test) : cotes, point sur le stade, `athleticsRoads(site)` (routes `stade-1`,
   `stade-2`, `surface: 'athletics'`, `laneM: 0`) ; `EdgeDef` étendu ; parcours `stade` (`sport: 'run'`) en fin de liste.
2. Parcours réservé à la course : `CourseSelection.setSport`, vignettes, rang, listes de groupe et de calendrier.
3. Vue : couloir de l'avatar par route (`laneM`), ni asphalte ni tracé de carte pour `athletics`.
4. Décor : `render/world/athletics-infield.ts` ; pelouse, cabine, cloche, portique, photographes déplacés.
5. Accueil et garage : scène et affiche du « Stade » ; entrée de nouveauté ; docs ; scénario e2e `stade`.

À surveiller : le choix « Stade » gardé au rechargement avant que le sport du garage soit connu ; un cycliste qui ne
doit jamais partir sur le stade ; aucun panneau de carrefour ni « sortir de la piste » sur le stade ; le rang des routes
existantes inchangé (protocole) ; l'empreinte du vélodrome (`velodrome-fete.test.ts`) à relever de nouveau.
