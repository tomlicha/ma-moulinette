# Montréal : l'hiver dans les rues — plan

**Spec :** [conception](../specs/2026-12-24-montreal-hiver-design.md). Exécution sur place, test d'abord.

1. **Rue** : `winter-street.ts` (bancs de neige, déneigeuse, chenillette), formes dans `winter-parts.ts`, posés par `city-streets.ts` qui leur fait de la place.
2. **Façades** : `city-layout.ts` (`Site.snowy` : guirlandes et bonshommes), formes dans `winter-parts.ts`, posées par `city-buildings.ts`.
3. **Boucle visuelle**, mesures, nouveauté, docs, vérifications, PR.

## Points à surveiller

Banc de neige en travers d'un passage piéton ou d'une voiture ; déneigeuse dans une voiture garée ; guirlande qui flotte loin du balcon ; bonhomme dans l'escalier ; rien de tout cela hors saison.
