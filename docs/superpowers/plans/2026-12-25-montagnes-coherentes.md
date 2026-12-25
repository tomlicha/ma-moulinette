# Montagnes cohérentes : plan

**But :** les trois reliefs d'une sortie (relief lointain du réseau, massifs mesurés, chaîne inventée) doivent avoir l'air d'un même monde, sans image plus chère.

**Choix (Tom : « la meilleure côté performance et rendu ») :** les formes actuelles restent ; au loin, une seule règle de couleur et une seule matière, peu coûteuse (couleur par sommet, facettes nettes, ombres des nuages). Le sol proche ne change pas. Écartés : ne changer que les couleurs (le style reste différent) ; refaire tout le relief lointain (long, risqué autour des routes).

**Spec :** ce document (la conception a été validée dans la conversation du 25/12).

## Contraintes

- Couches `render/world` → `render/core` ; une responsabilité par fichier ; un test à côté.
- Aucun triangle ni appel de dessin de plus ; aucune matière créée en roulant (tout se compile avant la première image).
- Vérifié en WebGL2 logiciel ici ; la fluidité réelle reste à mesurer sur appareil.

## À surveiller (ce qu'aucun test unitaire ne voit)

- Une couture là où les morceaux de sol s'arrêtent (1200 m, 800 m sur appareil modeste).
- La ville de Montréal et les grèves qui deviendraient des alpages au loin.
- L'hiver : une ville toute blanche au loin, ou des montagnes restées vertes.
- La première paroi rencontrée qui fige l'image (matière à roche non préparée).
- Le coucher de soleil et la nuit : la matière lointaine doit suivre la même lumière.

## Tâches

1. **Couleur commune** — `render/world/mountain-tone.ts` : `mountainTone(s: Slope, out: THREE.Color): THREE.Color`, `Slope = { x, z, eco, ny, woods, wild, fall }` (`eco` : étage de végétation, limite des arbres à 340 ; roche de 380 à 480 ou sur les faces raides ; neige à 570). `CHAIN_ECO = 570 / 880` pour la chaîne inventée. Test : pré vert, forêt plus sombre sous la limite des arbres seulement, neige à plat en altitude, roche sur les faces raides.
2. **Matière lointaine** — `render/world/far-relief.ts` : `farReliefMaterial(winter?, snow?)`, couleur lue dans l'attribut `farColor`, normale `distantFacets`, `cloudShade`.
3. **Massifs et chaîne** — `real-mountains.ts` et `buildMountainsSteps` : géométrie indexée, `farColor` par `mountainTone`, matière commune.
4. **Sol** — `terrain.ts` : attribut `farColor` par sommet ; relief lointain avec la matière commune (un triangle nul garde les matières du pré et de la roche préparées) ; les morceaux fondent vers `farColor` entre les deux distances où le relief passe aux facettes (`FACET_FADE_M`) ; la roche des parois reste dessinée au pixel par-dessus.
5. **Vérification** — captures avant et après, `tsc`, lint, tests, coût d'image relatif, `docs/performance.md`, audit daté, nouveauté, PR.

Chaque tâche : test d'abord, puis captures des vues de référence, liste des défauts, correction, jusqu'à liste vide.

## Appris en route

- Couleur interpolée entre des sommets à 96 ou 250 m : des taches floues. Une couleur par facette (interpolation `flat`) donne le style des arbres.
- Fondre aussi la roche des morceaux au loin effaçait les bancs des falaises et les parois des lacets : seul le pré fond.
- Le trait fin dans le ciel du Col n'est pas le câble du téléphérique mais la Route arc-en-ciel vue par en dessous (`hide=19` la retire) : laissé tel quel.
