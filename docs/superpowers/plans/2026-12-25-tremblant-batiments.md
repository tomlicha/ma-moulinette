# Mont-Tremblant : les bâtiments — plan

Spec : [2026-12-25-tremblant-batiments-design.md](../specs/2026-12-25-tremblant-batiments-design.md). Chaque étape : test d'abord.

1. `tremblant-spots.ts` : `townFrontage(layout, b)`, partagé par les terrasses et les commerces.
2. `tremblant-facades.ts` : où va chaque pièce d'un bâtiment (`facadesOf`), sans rien dessiner.
3. `tremblant-facade-parts.ts` : les formes (fenêtre, galerie, cheminée, lucarne, coin, soubassement, pignon, toit, allée).
4. `real-buildings.ts` : les maillages ; toits et pignons refaits ; `tremblant-village.ts` recule ses terrasses.
5. Captures avant/après, budget, Nouveautés, documentation, `impact.cjs`, PR.
