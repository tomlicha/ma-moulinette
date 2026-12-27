# Segments chronométrés

Des portions de route nommées (montées et sprints) qu'on chronomètre en roulant à vélo. La cible complète (records,
classements, maillots) est dans la [spec](../superpowers/specs/2026-12-26-segments-classements-design.md) ; ce document
dit ce qui est en place.

## En place (lot 1, 2026-12-27)

- **Catalogue** (`src/domain/segments/catalog.ts`) : 16 segments, des routes et des portions fixes. Placés sur le trajet à
  mesure qu'on avance : changer de route au carrefour change ce qui s'annonce.
- **Arches** (`src/render/world/segment-arches.ts`) : départ et arrivée, à pois rouges pour une montée, vertes pour un
  sprint, avec le nom, la longueur et la pente ; une ligne au sol (blanche au départ, à damier à l'arrivée), visibles à
  600 m. Le vélodrome garde son portique et sa ligne.
- **Départ d'un sprint** (`sprint-arch.ts`) : arche gonflable effilée, arrondie et penchée vers l'avant, deux petites
  ailes de chaque côté, un éclair au sommet, une banderole courbe (« SPRINT », le lieu, « DÉPART », la longueur), trois
  oriflammes de chaque côté dans les 21 m qui précèdent et cinq flèches néon animées dans les 24 m avant la ligne (jaune et vert, sans rien de dressé sur les bords).
- **Chrono** (`timer.ts`) : annonce 250 m avant, départ lancé en franchissant la ligne, instants interpolés entre deux
  pas, sans aspiration pendant l'effort.
- **À l'écran** (`src/ui/ride/segment-*`) : sur le côté droit, en tête de l'encart de la carte (demande de Tom, 2026-12-27 :
  jamais au milieu), « Le Mur · 1,3 km · 7,3 % » et « Départ dans 150 m », « C'est parti ! » 2 s, le temps et « Arrivée
  dans 400 m », puis le temps final 6 s. Quand le tour suivant est déjà parti (vélodrome), ce temps tient en une ligne
  sous le chrono. Sur téléphone, il prend la place de la carte ; au carrefour, la carte revient. Départ et arrivée en
  losanges sur la carte et le profil.

## Quand un temps ne compte pas

En sortie de groupe (balade comprise), en suivant quelqu'un, en séance de groupe à l'allure imposée, et pendant un palier
en roue libre : le segment ne s'annonce pas, ou s'abandonne. Pause, arrêt, saut sur le trajet ou changement de route
l'abandonnent aussi. La course à pied n'a pas de segments.

## À venir

Lot 2 : records gardés et classés, écarts en direct, top 5. Lot 3 : maillots. Lot 4 : hall of fame.
