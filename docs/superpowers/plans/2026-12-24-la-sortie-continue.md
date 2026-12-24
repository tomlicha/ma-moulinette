# La sortie continue : plan

> Exécution dans la session (superpowers:executing-plans). Spec : [design](../specs/2026-12-24-la-sortie-continue-design.md).

**But :** annoncer à qui pédale encore en fin de séance que la sortie continue, puis fermer le bilan.
**Architecture :** `app/ride-carry-on.ts` compte ; `ui/recap` affiche et ferme ; `composition/recap.ts` dit si c'était un groupe et pose le message sur la route.
**Contraintes :** une classe, une responsabilité, un test à côté ; e2e sur la CI seulement, cinq profils ; une entrée de nouveauté.

**À surveiller :** toucher un bouton pendant le décompte (la cible ne doit pas bouger) ; scénarios au trainer simulé, qui pédale sans cesse ; arrêt manuel (pas de décompte) ; message long sur iPhone 13 (844 × 390) ; second bilan après 120 s.

## Tâche 1 : le décompte
- [ ] Test `src/app/ride-carry-on.test.ts` : 5 s d'affilée → un seul `carried` ; arrêt au bout de 3 s → décompte effacé, repart de 5 ; `hold()` → rien jusqu'au prochain arrêt ; `stop()` → plus rien.
- [ ] `RideCarryOn({ pedaling })` : `watch()`, `hold()`, `stop()` ; événements `countdown(secondes | undefined)`, `carried`.

## Tâche 2 : le bilan et la route
- [ ] `RecapContent.afterGroup?: boolean` ; `RecapActions.onCarriedOn(message: string)` ; textes dans `ui/recap/carry-on-text.ts` (test à côté, textes de la spec).
- [ ] Bandeau superposé au graphique (rien ne se déplace quand il part) ; aperçu `?recap=groupe-pedale`.
- [ ] `composition/recap.ts` : `afterGroup` d'après la séance démarrée à l'horloge du groupe ; `onCarriedOn` → `w.followNotice`.
- [ ] Captures desktop et iPhone 13 de l'aperçu.

## Tâche 3 : scénarios, docs, nouveauté
- [ ] `finish.cjs` : décompte puis fermeture et message. `online.cjs` : séance de groupe courte menée au bout. `recap.cjs` : modes « pédale ». `planreturn.cjs` : toucher le bilan à l'ouverture.
- [ ] `recap.md`, `groupe.md`, `tools/e2e/README.md`, `catalog/2026-12-24-la-sortie-continue.ts`.
- [ ] `npx vitest run`, `npm run lint`, `npm run typecheck` ; pousser, ouvrir la PR.
