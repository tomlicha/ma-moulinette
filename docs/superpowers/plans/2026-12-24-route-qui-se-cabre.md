# La route qui se cabre : plan

**Spec :** [conception](../specs/2026-12-24-route-qui-se-cabre-design.md). Exécution en direct, dans la session.

- [x] `src/render/core/road-bend.ts` et son test : hauteur cible, rampe, lissage, projection des matériaux.
- [x] `ride-view.ts` : hauteur lissée posée sur la caméra, `data-bend` sur le canevas, nulle au départ du garage.
- [x] Noms (`others.ts`) et meneur (`leader-sight.ts`) : même déformation.
- [x] Scénario `pente` (`ride-bench.html?pose`), carte d'impact, README.
- [x] Nouveauté, journal des décisions (`docs/design/sortie.md`).

À surveiller à la revue : défauts du terrain lointain, objets manquants au bord du champ, départ du garage, cabines,
coût sur les téléphones.
