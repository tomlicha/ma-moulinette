# Montréal, la rue vivante — conception

Date : 24 décembre 2026. Demandé par Tom (« diversifie aussi les détails urbains »). Il a choisi, parmi cinq familles
proposées, de « commencer par la rue » : la rue vivante, les bordures et jardins, les cônes et cheminées de vapeur.
Suite de [2026-12-24-montreal-immeubles-design.md](2026-12-24-montreal-immeubles-design.md).

## Intention

Entre la chaussée et les façades, il n'y a que des poteaux et du sol beige. On veut une rue habitée, qu'on reconnaît
comme montréalaise, lisible à 30 km/h depuis la caméra derrière le cycliste, dans le style à facettes du jeu.

## Coupe de la rue (tronçons de ville du circuit de Montréal seulement), depuis l'axe

| De – à | Quoi |
|---|---|
| 0 – 3,5 m | chaussée (inchangée) |
| 3,5 – 5,6 m | bande de stationnement : voitures garées, stations de vélos, cônes, cheminées de vapeur |
| 5,6 – 5,8 m | bordure de béton |
| 5,8 – 7,6 m | trottoir : poteaux et lampadaires (déplacés là), bancs et poubelles, bornes-fontaines, boîtes aux lettres, abribus |
| 7,6 m – façade | devant les plex assez reculés : pelouse, clôture de fer ou haie, avec un passage devant la porte |

Dans les 22 m d'un carrefour, rien ne change (le trottoir étroit d'avant).

## Objets

Voitures (berline, compacte à hayon, VUS ; couleurs variées), station de vélos en libre-service, abribus, banc et
poubelle, borne-fontaine, boîte aux lettres rouge, cônes orange, cheminée de vapeur orange et blanc avec ses bouffées.
Ni logo ni texte. Posés par règle, toujours au même endroit, avec des trous : la rue ne doit pas faire papier peint.

## Hors périmètre

Carrefours, ruelles, passages piétons, feux, commerces, murales, décor d'hiver, jour de course, Tremblant.

## Ce qui serait un échec

Un objet sur la chaussée, dans un immeuble, en l'air ou enterré ; une file de voitures identiques ; un téléphone qui ne
suit plus ; un changement ailleurs que dans la ville de Montréal.

## Contraintes

Couche `render` ; rien au paquet d'entrée ; un maillage instancié par sorte d'objet, dessiné à moins de 220 m ; neige
sur le dessus des objets en hiver ; un test à côté de chaque module ; e2e sur les cinq appareils par la CI ; une entrée
de nouveauté. Budget, sur `shot=ride&course=montreal` : au plus +80 000 triangles et +20 appels de dessin.

## Approches

- **A. Objets instanciés posés par règle** (retenue) : suit le tracé, rien à relever, coût maîtrisé.
- **B. Mobilier relevé dans OpenStreetMap** : plus fidèle, mais rare et inégal pour ces objets.
- **C. Modèles GLB** : plus fins, mais à produire et à charger.
