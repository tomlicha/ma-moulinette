# L'hiver au Québec : Montréal et Mont-Tremblant sous la neige

18 décembre 2026. Taille : projet (saison, rendu de deux régions, cinq appareils).

## Intention

Tom veut **un vrai paysage d'hiver**, avec des flocons qui tombent et un sol blanc, **seulement sur le GP de Montréal et sur Mont-Tremblant**. Ce sont les deux parcours québécois, où l'hiver est la vraie saison de décembre à février. Le reste du monde (La Rive, le réseau, l'Alpe d'Huez, le Vélodrome, la route arc-en-ciel) reste comme aujourd'hui.

- **But** : entre le 1er décembre et le 28 ou 29 février, rouler à Montréal ou à Tremblant, c'est traverser un monde blanc où il neige. Le 1er mars, l'été revient.
- **Hors sujet** : l'hiver ailleurs que dans ces deux régions, neige qui s'accumule pendant la sortie, traces de pneus, physique (adhérence, vitesse), vent, brouillard, nuit, sons.
- **Raté si** : un pan des deux régions reste vert en plein hiver (toit, pré, rocher oublié), le monde paraît sale ou gris au lieu de blanc et lumineux, une frontière nette entre l'été et l'hiver se voit, la fluidité baisse sur le PC Intel ou sur iPhone, ou le budget de lancement est dépassé.

## Quand

- **Saison d'hiver** : du 1er décembre au dernier jour de février compris, à l'heure de l'appareil (décision de Tom pour la fin ; le début au 1er décembre est mon choix, accepté avec la recommandation). Elle se calcule dans une fonction pure `isWinterSeason(date)`, à côté de `isChristmasSeason` (`src/domain/season/`).
- **Noël** (décor des carrefours, 25 novembre au 6 janvier) ne change pas. Là où il touche les deux régions, il se pose par-dessus la neige.
- **Aucun réglage pour le cycliste** (décision de Tom : « c'est moi qui décide, pas l'utilisateur »). Seul le calendrier compte. La saison est lue à la construction de la vue 3D, comme `christmas` dans `composition/ride.ts`. Une sortie commencée le 28 février reste en hiver jusqu'à la reconstruction suivante.

## Où : les régions, et leur bord

Montréal (au sud) et Mont-Tremblant (à l'est) ne sont pas des mondes à part : ce sont des **régions réelles** du même monde que La Rive (`NetworkDef.regions`, `docs/design/vraies-routes.md`), dont le relief se fond dans le pays inventé sur quelques centaines de mètres (`WorldLayout.regionWeight`, de 0 à 1).

- **La neige suit ce poids** (mon choix) : le blanc du sol, les calottes des arbres et la neige des toits valent `k = poids de la région` (le plus fort des deux régions, pondéré par l'hiver). Le passage de l'été à l'hiver se fait donc progressivement sur le fondu déjà en place, sans frontière nette. La route de liaison depuis La Rive blanchit à mesure qu'on approche.
- **Les flocons** suivent le poids à la position de la caméra : nuls dans le pays inventé, ils apparaissent dans le fondu et sont pleins dans la région. Vue depuis Montréal, La Rive au nord reste verte au loin.
- Les décors propres à une région (bâtiments de Montréal, maisons, lacs, pistes et remontées de Tremblant) sont entièrement en hiver, puisqu'ils sont dans la région.

## Façons de faire envisagées

**Sol blanc**

| | Façon | Pour | Contre |
|---|---|---|---|
| 1 | Repeindre au chargement : couleurs du terrain, calottes sur les arbres | rien à payer pendant la sortie | il faut passer pièce par pièce, et un oubli reste vert |
| 2 | Une règle commune aux matériaux : toute face tournée vers le ciel blanchit | fidèle, rien n'est oublié, les futures pièces suivent | touche tous les matériaux, coût par pixel, et pèse sur le budget de lancement |

**Flocons**

| | Façon | Pour | Contre |
|---|---|---|---|
| A | Flocons 3D dans une boîte qui suit la caméra, un seul dessin, animés par la carte graphique | profondeur réelle : ils passent devant et derrière l'avatar et les arbres | un peu de travail de réglage |
| B | Flocons peints sur l'écran | le moins cher | plats, ne passent jamais derrière un objet : on ne croit pas au paysage |

**Retenu (choix de Tom) : 1 pour le terrain et les arbres, 2 seulement pour les bâtiments et les rochers, et A pour les flocons.**

## Ce qui est décidé

### Terrain (façon 1)
- Quand l'hiver est actif, les couleurs du terrain calculées à la construction (`world.ts`, `real-terrain.ts`, `real-mountains.ts`, terrains de Montréal et de Tremblant) se mélangent vers une **palette d'hiver**, selon `k`. Les tons d'herbe (`grassDark`, `grassLight`, `grassDry`, `forestFloor`) deviennent des blancs, avec un léger bleuté dans les creux et à l'ombre des forêts pour garder du relief. La roche des pentes raides reste visible : la neige ne tient pas sur les parois.
- Les textures du sol peintes au chargement (`ground-paint.ts`, `ground-wear.ts`) ont une variante d'hiver (neige tassée, quelques touffes qui percent), mélangée selon `k`. Elles gardent la règle du sol moins uni : des défauts, mais un rendu propre.
- **La route reste grise et lisible**, bordée de bourrelets de neige. Le bas-côté devient de la neige tassée et grisée, et à Montréal, les trottoirs sont déneigés et gris. Les marquages restent.
- **Les lacs de Tremblant** gèlent : glace bleu pâle, mate, sans reflets d'eau.
- **Les pistes du mont Tremblant** (`ski-area.ts`, aujourd'hui couloirs d'herbe pâle) deviennent des couloirs de neige damée, un peu plus blancs et lisses que la forêt enneigée autour.

### Arbres et végétation (façon 1)
- Les sapins, les feuillus à facettes et les érables reçoivent une **calotte de neige** sur le dessus de leurs étages, construite une fois par modèle, en variante d'hiver posée là où `k` le demande. **Les érables gardent leurs feuilles et leurs couleurs** (décision de Tom), avec de la neige posée dessus. Les autres feuillus les gardent aussi (mon choix, par cohérence). Les feuilles mortes au sol disparaissent sous la neige.
- Les arbres restent à facettes (préférence de Tom).

### Bâtiments et rochers (façon 2, partielle)
- Une règle de matériau commune (nœud TSL) blanchit les faces tournées vers le ciel, selon `k` : toits, dessus des rochers, murets, bancs. Elle s'applique **seulement** aux matériaux des bâtiments (immeubles de Montréal, maisons, chapelle et sites de Tremblant) et des rochers des deux régions.
- Elle ne s'applique ni à l'avatar, ni au vélo, ni aux autres coureurs, ni aux voitures, ni aux panneaux, ni au HUD 3D.

### Flocons (façon A)
- Une boîte de flocons qui suit la caméra, dessinée en un seul appel. La chute et la dérive sont calculées par la carte graphique à partir du temps, et le processeur ne pose chaque image que la position de la caméra et l'intensité (le poids de la région). Les flocons sont petits, blancs et doux, et tombent lentement : une neige calme, pas une tempête.
- Leur nombre dépend de la qualité : moins en qualité basse (tactile), plus en qualité haute. Les valeurs se fixent à la mesure. Hors des deux régions, la boîte n'est pas dessinée du tout.

### Ciel et lumière
- Dans les deux régions, l'horizon et la brume se teintent un peu plus de blanc selon le poids à la caméra, mais restent **lumineux** : on garde le soleil (préférence de Tom pour des couleurs vives qui brillent). La lumière ne change pas de direction.

### Garage
- Le garage ne change pas. Si le monde derrière la porte se trouve dans une des deux régions, il est en hiver.

## Contraintes

- **Couches** (`docs/architecture.md`) : la saison dans `src/domain/season/`, le branchement dans `src/composition/`, le rendu dans `src/render/`. Rien dans `main.ts`.
- **Les autres régions au bit près** : sans hiver, ou loin des deux régions, le monde est identique à aujourd'hui (`world-layout-golden.test.ts` inchangé).
- **Fluidité** : mesurer avant et après avec `tools/perf` sur le PC Intel, à la régularité et non à la moyenne, sur Montréal et sur Tremblant. Ne jamais lancer de mesure pendant qu'une autre session mesure. Aucun bruit calculé au pixel sur de grandes surfaces.
- **Budget de lancement** (165 Kio, saturé) : le code de l'hiver se charge avec la vue 3D, pas au lancement. Seule `isWinterSeason` peut être dans le paquet de départ (quelques octets), et si elle dépasse, le relèvement est une décision de Tom.
- **Cinq profils** : un scénario e2e dans `tools/e2e/` qui force l'hiver (paramètre de page en développement, comme `quality`), part sur Montréal et vérifie que la sortie démarre et que les flocons existent, puis qu'ils n'existent pas à La Rive, sur desktop, mac, pixel9, iphone13 et ipad.
- **Nouveautés** : une entrée `new` dans `src/domain/whatsnew/catalog/`, avec `featured`, qui mène au GP de Montréal.
- **Tests unitaires** à côté : saison (bornes, années bissextiles), mélange de la palette selon `k` (0 donne l'été au bit près).

## Laissé au constructeur (mes choix, à corriger si besoin)

- Les teintes exactes de la palette d'hiver et la densité des flocons, à valider sur captures avant de coder la suite, comme pour le sol moins uni.
- Un paramètre de page `?hiver=1` ou `?hiver=0` **en développement seulement** (comme `drawEveryMs`), pour les captures et l'e2e : jamais en production.
- **Point d'arrêt sur captures** : un premier lot (saison, sol blanc des deux régions, captures de Montréal et de Tremblant sur ordinateur et iPhone) passe sous les yeux de Tom avant les arbres, les toits et les flocons. L'entrée de nouveauté arrive avec le dernier lot.
- **Rochers** : les bâtiments des deux régions ont déjà leurs propres matériaux (`city-buildings.ts`, `real-buildings.ts`). Pour les rochers, le poids `k` est porté par instance, afin que La Rive reste identique au bit près.
