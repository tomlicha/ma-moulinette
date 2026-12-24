# Montréal : les signatures — plan

**Spec :** [conception](../specs/2026-12-24-montreal-signatures-design.md). Exécution sur place, test d'abord.

1. **Données** : `tools/routes/montreal-shops.mjs` → `montreal-shops-data.ts` ; `montreal-city.ts` : `shops()`.
2. **Lettres** : `block-letters.ts`, repris par « ARRÊT » et les enseignes.
3. **Devantures et terrasses** : `storefronts.ts` (les places, sans dessin), `storefront-parts.ts` (les formes), posées par `city-streets.ts`.
4. **Panneaux de stationnement** : `street-layout.ts`, `street-parts.ts`.
5. **Murales** : `murals.ts` (le choix des murs), `city-layout.ts` (mur sans fenêtres), `city-parts.ts` (les dessins).
6. **Boucle visuelle**, mesures, nouveauté, docs, vérifications, PR.

## Points à surveiller

Deux commerces au même endroit d'une façade ; devanture cachée par un escalier ; enseigne lue à l'envers ; terrasse dans une rue transversale ou une ruelle ; murale sur un mur collé à un voisin.
