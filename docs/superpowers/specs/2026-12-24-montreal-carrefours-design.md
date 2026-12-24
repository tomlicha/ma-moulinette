# Montréal : carrefours et ruelles — conception

Date : 24 décembre 2026. Demandé par Tom (« Carrefours et ruelles »). C'est le **lot 2** de la [conception du 17 décembre](2026-12-17-montreal-ville-design.md) (approche « mélange » choisie par Tom), resté à faire, plus les ruelles. Suite de la [rue vivante](2026-12-24-montreal-rue-design.md).

## Intention

Aujourd'hui les immeubles de Montréal se suivent sans qu'aucune rue ne les coupe. Le cycliste doit voir des rues transversales là où elles sont en vrai, et des ruelles entre les plex.

## Ce qui est relevé, ce qui est inventé

| Élément | Source |
|---|---|
| Rues transversales (place, direction, largeur selon la catégorie) | OpenStreetMap (`highway` de primary à living_street) |
| Feux, panneaux d'arrêt | nœuds OpenStreetMap près du débouché |
| Passages piétons, barrière de course, voiture qui attend derrière | règle : à chaque débouché |
| Ruelles (voie étroite, clôtures de bois, hangars, verdure) | **inventées** dans les trous entre les immeubles : les vraies ruelles du relevé courent derrière les bâtiments et ne débouchent pas sur le circuit |

## Objectifs

- Chaque rue transversale : chaussée et trottoirs sur 30 m, qui suivent le sol ; aucun immeuble, arbre ni décor de Noël dessus.
- Au débouché : la bordure, le stationnement, les voitures, le mobilier, les poteaux et les lampadaires s'interrompent.
- Signalisation : passage piéton en travers du débouché, feu sur mât là où il y en a un, « ARRÊT » québécois là où il y en a un.
- Circuit fermé : barrière au débouché, une voiture arrêtée derrière.
- Coût : au plus +40 000 triangles et +12 appels de dessin sur `shot=ride&course=montreal`.

## Hors périmètre

Circulation qui roule, piétons, noms de rues, carrefours du réseau (déjà dessinés), Tremblant, côte Camillien-Houde.
