# Montréal : carrefours et ruelles — plan

**Spec :** ../specs/2026-12-24-montreal-carrefours-design.md

## Contraintes

- Données lourdes importées par `src/render/` seulement (budget de lancement : 167 Kio).
- Un test à côté de chaque module ; rien dans `main.ts` ; e2e sur la CI seulement.
- `ROAD_HALF` = 3,5 m ; coupe de la rue de `street-layout.ts`.

## Review Focus

- Deux rues presque au même endroit (terre-plein, biais) : un seul débouché lisible, rien qui se chevauche.
- Rue très en biais : l'ouverture dans le trottoir s'élargit avec elle.
- Terrain en pente sur 30 m : la chaussée transversale ne s'enfonce pas sous le sol.
- Débouché au bord d'un tronçon de ville ou près d'un carrefour du réseau : rien de dessiné à moitié.
- Une ruelle ne traverse ni immeuble ni rue transversale.

## Tâches

1. **Données** : `tools/routes/montreal-junctions.mjs` → `montreal-junctions-data.ts` ; `montreal-city.ts` expose `crossStreets()` dans le monde. Test : chaque rue part du circuit et s'en éloigne de 20 m au moins ; aucune sur Camillien.
2. **Géométrie** (`cross-streets.ts`) : débouchés (route, côté, intervalle), intervalles ouverts des bandes, emprises à dégager, ruelles dans les trous. Tests.
3. **Sol** (`world.ts`) : bandes de la rue interrompues aux débouchés, chaussée et trottoirs transversaux, passages piétons, voie des ruelles ; emprises dégagées (immeubles, arbres, Noël).
4. **Objets** (`street-parts.ts`, `city-streets.ts`, `roadside.ts`) : feux, ARRÊT, barrières, voitures arrêtées, clôtures, hangars, buissons ; rien du mobilier de rue dans un débouché. Tests.
5. **Livraison** : boucle à l'image (skill design-iteratif, été, hiver, Noël), mesures, nouveauté, docs, budget, PR.
