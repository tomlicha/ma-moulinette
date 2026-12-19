# Montréal, une vraie ville : immeubles, carrefours, voitures — conception

Date : 17 décembre 2026. Demandé par Tom. Suite de [vraies-routes.md](vraies-routes.md) (section Montréal) et des repères de Mont-Tremblant (#102, #106, #111).

## Intention

Le circuit du GP de Montréal est urbain, mais il se dessine aujourd'hui dans le décor des Érables : prés, bois, arbres partout. Tom veut qu'on roule **en ville** : des immeubles de chaque côté, de vrais carrefours, des voitures garées, un mobilier de rue. Le but est que le joueur reconnaisse la ville (l'avenue du Parc, le boulevard du Mont-Royal, l'université), comme à Mont-Tremblant et à l'Alpe : *l'identité vient du lieu*.

## Ce qui est urbain, ce qui reste forêt

| Route du réseau | Décor |
|---|---|
| `montreal-parc` (avenue du Parc, montée à la ligne), `montreal-parc-bas` (aller-retour au demi-tour) | ville |
| `montreal-polytechnique` (côte de la Polytechnique, campus de l'Université de Montréal) | ville |
| `montreal-pagnuelo` (avenue Pagnuelo, Outremont) | ville |
| `montreal-liaison` (Route de Montréal, liaison inventée, 1,1 km, La Rive → demi-tour) | ville *(choix de l'assistant : c'est le prolongement de l'avenue du Parc)* |
| `montreal-camillien` (côte Camillien-Houde, chemin Remembrance) | **forêt, inchangée** (décision de Tom : « garder de la forêt ici est ok ») |

Le raccord entre ville et forêt se fait en fondu le long de la route, pas en coupure nette.

*Précision à la mise en œuvre* : ville et parc suivent les tronçons `'town'`/`'park'` déjà relevés dans OpenStreetMap, pas les identifiants de route. Les 474 derniers mètres de Camillien-Houde ressortaient « ville » (trottoir noté dans OpenStreetMap) ; le 18/12, Tom a demandé la forêt jusqu'en haut : toute la côte est désormais en `'park'`.

## Objectifs

- Des **immeubles réels** (emprise et hauteur d'OpenStreetMap) de part et d'autre des tronçons urbains.
- **Moins d'arbres** en ville : plus de bosquets du pays inventé ; des arbres de rue isolés, en alignement.
- Un **sol de ville** : trottoirs, bordures, pas de pré ni de hautes herbes au pied des immeubles.
- De **vrais carrefours** : rues transversales, passages piétons, feux, panneaux d'arrêt, à leur place réelle.
- Des **voitures garées** le long des trottoirs et des **voitures arrêtées** aux rues transversales, derrière des barrières (le circuit est fermé le jour de la course : aucune ne roule).
- Du **mobilier de rue** : lampadaires, bornes, abribus, bancs, poubelles, barrières de foule près de l'arrivée.
- Tout cela à un coût de dessin qui tient sur les cinq appareils.

## Hors périmètre

- Circulation qui roule (le circuit est fermé).
- Piétons animés, foule animée (la foule de l'arrivée, si elle vient, est un lot ultérieur).
- Intérieurs, façades détaillées au-delà de rangées de fenêtres, enseignes lisibles.
- Le fleuve et le centre-ville au loin, la croix et le belvédère (déjà dans « Reste à faire » de vraies-routes.md, séparés).
- Changer le tracé, les altitudes ou le relief.
- Les autres routes (Alpe, Mont-Tremblant) : leur décor ne doit pas bouger d'un bit.

## Ce qui serait un échec

Même si tout fonctionne techniquement : un Montréal qui ressemble à une rangée de boîtes identiques ; un monde qui ne tient plus à l'écran sur téléphone ; des immeubles dans la chaussée ou en l'air (cf. PR #114 : maisons et sapins en l'air) ; un budget de lancement dépassé ; des changements visibles ailleurs que sur Montréal.

## Contraintes

- **Architecture en couches** (`docs/architecture.md`) : données et règles dans `src/domain/course/courses/`, dessin dans `src/render/world/`, rien dans `main.ts`. Un test à côté de chaque classe.
- **Budget de lancement** (165 Kio, saturé) : les données lourdes (immeubles) vont dans des modules importés par `src/render/` seulement, chargés avec la vue 3D ; **rien dans le paquet d'entrée**.
- **Appels de dessin** : tout en instances groupées (un appel par forme de modèle, pas par immeuble) ; la chaîne de Mont-Tremblant (`real-buildings.ts`, 479 bâtiments) est le modèle. Tout objet posé loin passe par `GroundedInstances` / `CoarseGround` (le sol lointain est plus grossier que le relief exact).
- **Montréal est une région réelle au sud** (`turns: 1`, fondu en z) : les données relevées se projettent par `regionToWorld`.
- **Tests sur cinq appareils** (desktop, mac, pixel9, iphone13, ipad) : scénario e2e dans le même changement que le correctif (règle ferme) ; pas d'e2e en local, la CI les joue ; une PR vers `main` à la fin de chaque lot.
- **Nouveautés** : une seule entrée pour la fonction (« Montréal devient une ville »), créée au lot 1 et modifiée aux suivants si le texte doit évoluer (CLAUDE.md : une entrée par fonction, pas par commit).
- Éviter les données d'OpenStreetMap trop lourdes pour Overpass (la relation de la ville l'est) : requêtes par boîte autour des routes, `out geom;`, cache disque, comme `landmarks-lib.mjs`.

## Approches envisagées

- **A. Tout relevé dans OpenStreetMap** (immeubles, feux, arrêts, passages, voitures). Fidèle, mais les voitures et le mobilier d'OSM sont rares et inégaux ; données lourdes.
- **B. Tout fabriqué par règle** (rangées de façades le long des tronçons « urbains »). Léger, mais sans rien de réel ; Tom veut un lieu reconnaissable.
- **C. Mélange — retenu par Tom.** Immeubles, carrefours, feux, arrêts et passages relevés dans OSM ; voitures, mobilier et arbres de rue posés par règle à partir du tracé et des trottoirs.

## Les trois lots (une PR chacun, vers `main`)

### Lot 1 — Immeubles et fin des arbres

- `tools/routes/montreal-buildings.mjs` → `montreal-buildings-data.ts` (même forme que `tremblant-buildings`) : emprises le long des routes urbaines, jusqu'à ~60 m de l'axe, avec hauteur (`height`, sinon `building:levels` × 3 m, sinon tirage reproductible par type : immeuble résidentiel bas à Outremont, brique à 2-3 étages sur l'avenue du Parc, pavillons du campus plus hauts).
- `real-buildings.ts` généralisé ou doublé d'un `city-buildings.ts` : volumes à toit plat (ou à pans pour les maisons d'Outremont), rangées de fenêtres, corniches, quelques couleurs de brique et de pierre grise ; instances groupées par modèle.
- **Zone urbaine** : une fonction du `WorldLayout` donne, en (x, z), la part de ville (route la plus proche et fondu aux extrémités) ; le décor (arbres, rochers, herbes, fleurs) s'en sert pour se raréfier et ne laisser que des arbres de rue ; le sol y prend une teinte de trottoir et de bitume plutôt que de pré. Camillien-Houde garde la valeur 0.
- Les emprises des immeubles s'ajoutent aux `clearings`.
- Test du domaine (parsing, projection, aucun immeuble sur la chaussée), test du rendu (instances, pas d'immeuble en l'air), scénario e2e Montréal sur les cinq profils. Entrée de nouveauté créée.

### Lot 2 — Carrefours

- `tools/routes/montreal-junctions.mjs` : rues transversales (nœuds de `highway` de la rue d'à côté), passages piétons, feux, panneaux d'arrêt, dans la même chaîne que `tremblant-roadside` ; leur dessin : bandes blanches, feux sur mât, panneaux québécois (déjà faits pour Tremblant : `sign` de `places.ts`).
- Les rues transversales : chaussée dessinée sur 20 à 30 m de chaque côté, bordée d'immeubles (lot 1), barrière de course au débouché.
- Test et e2e comme au lot 1.

### Lot 3 — Voitures et mobilier

- Voitures garées : le long des bordures de route, en alternance de marques de modèle (3 ou 4 formes à facettes, plusieurs couleurs), jamais dans la chaussée ni devant une entrée ; voitures arrêtées derrière les barrières des rues transversales ; trous réguliers (entrées, bornes d'incendie).
- Mobilier : lampadaires, abribus, bancs, poubelles, bornes d'incendie, vélos en libre-service ; barrières de foule le long des 300 derniers mètres avant la ligne.
- Instances groupées, rayon de visibilité limité (`near-field`) ; mesure du coût de dessin avec le banc `tools/perf`.
- Test et e2e comme au lot 1.

## Ce que les lots laissent au constructeur

- Les seuils de fondu entre ville et forêt, la teinte du sol urbain, la densité d'arbres de rue, les couleurs et formes de voitures, la forme du fondu aux extrémités de Camillien-Houde.
- Savoir si `real-buildings.ts` se généralise ou si la ville a son module (au plus simple qui garde Tremblant identique, au bit près).
- La liste exacte des carrefours relevés, après lecture des données.
- La mesure des appels de dessin sur Montréal avant et après chaque lot (le « reste à voir sur téléphone » de Tremblant montre que c'est le risque principal).

## À vérifier sur appareil (non vérifiable ici)

L'image et la fluidité sur de vrais iPhone, iPad et Pixel : WebKit de Playwright n'est pas Safari ; dit dans chaque compte rendu.
