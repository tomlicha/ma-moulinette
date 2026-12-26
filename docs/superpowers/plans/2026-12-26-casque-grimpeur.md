# Casque 2 (grimpeur) et choix du modèle : plan

> Exécution dans la session, sans sous-agents.

**But :** le cycliste choisit le modèle de son casque au vestiaire ; le premier choix après l'aéro est le grimpeur ajouré.

**Spec :** `docs/superpowers/specs/2026-12-26-casques-design.md`

## Décisions

- Emplacement `helmetmodel` (« Modèle de casque »), absent de la course à pied. Pièce `casque-grimpeur`, donnée à tous (`from: 'base'`), `shape: { helmetModel: 'climb' }`. L'aéro reste l'origine, sans pièce.
- L'aéro reste dans les modèles des coureurs. Ses parties noires passent dans la zone `helmetLiner` (les sangles gardent `liner`).
- Les autres coques sont des fichiers à part (`src/assets/helmet-climb.glb`), chargés seulement quand on les porte, écrits dans le repère de l'os `head` : `head.add(mesh)` suffit. Zones `shell`, `shellAlt` (suivent `helmet`, `helmetAlt`) et `liner`.
- La coque d'origine ne se cache qu'une fois l'autre posée : jamais de tête nue pendant le chargement.
- Une coque autre que l'aéro couvre au moins le volume où l'aéro tasse les cheveux (`hairCover`).

## Fichiers

| Tâche | Fichiers | Preuve |
|---|---|---|
| 1. Domaine et vestiaire | `wardrobe/helmet-model.ts`, `pieces.ts`, `closet-model.ts`, `piece-tile-art.ts`, `piece-art.ts`, `garage/fit.ts`, `piece-framing.ts` | `vitest run src/domain src/ui` |
| 2. Modèle 3D | `tools/assets/helmet-climb.ts`, `head.ts`, `build.ts`, `asset-contract.ts` | test : les cheveux et la tête restent sous la coque ; captures sous six angles |
| 3. Rendu | `core/assets.ts`, `riders/helmet-swap.ts`, `region-material.ts`, `rider.ts`, `garage-rider.ts`, `posed-figure.ts`, `piece-studio.ts`, `light-assets.ts` | tests de `HelmetSwap` et de `shownOf` |
| 4. Livraison | scénario e2e `casque.cjs`, entrée de nouveauté, PR | CI sur les cinq appareils |
