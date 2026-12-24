# Montréal : des immeubles qu'on reconnaît — conception (tour 1)

Date : 24 décembre 2026. Demandé par Tom. Suite de [montreal-ville](2026-12-17-montreal-ville-design.md) (lot 1).

## Intention

Retravailler, tour après tour, la qualité des bâtiments et des objets urbains de Montréal et de Mont-Tremblant. En roulant, on doit **reconnaître le lieu**, pas seulement voir de plus jolies boîtes.

Le programme, un tour et une PR par sujet :

1. **Immeubles de Montréal** (ce document).
2. Maisons et station de Mont-Tremblant.
3. Objets existants : lampadaires, poteaux, parapets.
4. Voitures garées, mobilier et carrefours (lots 2 et 3 du 17 décembre, jamais construits).

## Ce qu'on voit aujourd'hui

- De grandes boîtes avec la même grille de fenêtres sur les quatre faces, sans porte ni rez-de-chaussée.
- Des toits à deux pans sur des immeubles de trois étages : la hauteur par défaut (9,5 m) tombe sous le seuil « maison », d'où de grands triangles sombres. Les plex de Montréal ont le toit plat.
- De longues façades d'un seul tenant (jusqu'à 150 m).

## Objectifs

- **Plex** (les petits immeubles de 2 ou 3 étages) : la façade coupée en logements de 6 à 9 m, chacun avec sa brique et sa corniche ; toit plat ; porte, fenêtres encadrées ; **escalier extérieur** et balcon côté rue.
- **Immeubles hauts et pavillons** : un rez-de-chaussée distinct (entrée, vitrage), des fenêtres encadrées, un couronnement ; la brique jaune des pavillons de l'université.
- Toit à deux pans réservé aux vraies maisons basses.
- Style à facettes et couleurs franches, comme les arbres. Pas de photoréalisme, pas de texture photo.

## Hors périmètre

Mont-Tremblant et tout autre parcours (rien ne doit y bouger) ; les lampadaires, poteaux, parapets, voitures, mobilier, carrefours (tours 3 et 4) ; le sol ; les emprises et hauteurs relevées ; les intérieurs et les enseignes.

## Ce qui serait un échec

Des boîtes toujours identiques ; un escalier dans la chaussée ou en l'air ; un défaut visible de près (pièces qui se traversent, fenêtre flottante, jour entre deux pièces) ; une image plus saccadée sur téléphone ; un lancement plus lourd.

## Contraintes

- `src/render/world/`, une classe ou un module par responsabilité, un test à côté ; rien dans `main.ts`, rien dans le paquet d'entrée.
- Tout en instances groupées : un maillage par forme, jamais par immeuble.
- Les détails qui ne se lisent que de près (portes, cadres, escaliers, balcons) ne se dessinent qu'autour du cycliste, sans multiplier les appels de dessin. La silhouette (murs, toits, corniches, fenêtres) reste visible au loin.
- Placement reproductible (tiré du lieu), identique d'une sortie à l'autre.
- Neige d'hiver sur les toits, comme aujourd'hui.
- Coût mesuré avant et après (skill `scenes-animees`) : triangles, appels de dessin, temps d'image.
- Scénario `montreal` sur les cinq appareils, par la CI. Une entrée de nouveauté.

## Méthode d'un tour (skill `design-iteratif`)

Photos de référence, capture « avant », puis : changer une chose, capturer de près sous trois angles et à la distance du jeu, lister les défauts, corriger. Quand la liste est vide, envoyer l'avant et l'après à Tom ; ses retours relancent la boucle jusqu'à son accord.

## Approches

- **A. Détails fabriqués par règle sur les emprises relevées — retenue.** Découper les façades, poser portes, cadres, corniches, escaliers en instances. Reconnaissable, léger à télécharger ; demande des règles de placement et un tri par distance.
- **B. Seulement portes et fenêtres.** Rapide, mais anonyme.
- **C. Modèles d'immeubles sculptés (GLB).** Plus riches de près, mais s'adaptent mal aux emprises réelles et alourdissent le chargement.

## Laissé au constructeur

Les cotes exactes, les teintes, le seuil entre plex et immeuble, la portée des détails, la forme des escaliers : réglés à l'image, pendant la boucle.
