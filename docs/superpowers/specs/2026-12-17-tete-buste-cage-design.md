# Tête et buste en cage lissée — conception

17/12/2026. Worktree `zwift-2-tete`, branche `tete-buste` (depuis main f3db9e6).

## Intention

Tom regarde la tête de près (vestiaire, garage, gros plans) et la trouve ni naturelle ni de qualité, **tout sauf
les oreilles**. Le buste est « extrêmement mal fait en général, d'autant plus pour la femme ». Il veut des têtes et
des bustes **plus réalistes tout en restant assez simples**, des **formes harmonieuses** et des **visages avec du
caractère** : **un visage unique par personnage** (homme, femme), soigné, pas un visage à régler.

Constat sur main (rendus dans le scratchpad de la session, `avant/`) :

- Visage : grands plans plats, sans pommettes, tempes ni creux sous l'œil ; menton sans projection de profil ;
  yeux petits et mi-clos ; sourcils en trait peint ; nez coupé net sur deux trous ; lèvres en bourrelet ; peau
  d'une seule couleur (effet plastique). Le visage de la femme est un triangle étroit et pointu.
- Buste : une boîte presque droite couverte de bosses ; la surface ondule sous le maillot ; poitrine de la femme
  en deux bosses collées, au dessous cassé en dents de scie ; taille étranglée, épaules carrées ; cou en cylindre
  épais planté dans les épaules.

Cause probable des défauts du buste : le corps entier est extrait d'une grille de **5 mm**
(`polygonize(implicit, …, 0.005)` dans `tools/assets/avatar.ts`) puis ramené à 18 000 triangles. Les volumes
fins (poitrine, clavicules) y sont sous-échantillonnés. À mesurer avant de corriger.

## Objectifs

1. Un visage d'homme et un visage de femme **modelés**, d'après les plans d'une tête réelle (front, tempes,
   orbites, pommettes, joues, arête et ailes du nez, bouche, menton, angle de mâchoire), lisses et harmonieux.
2. Un buste d'homme et un buste de femme modelés de même : cage thoracique, clavicules, pectoraux ou poitrine
   (une masse sous un maillot de sport, au dessous doux), taille, dos, omoplates, raccord aux épaules ; et le
   **cou** (sterno-cléido-mastoïdiens, trapèzes en pente, nuque), de la mâchoire au col.
3. Une **peau nuancée** : lèvres et joues légèrement rosées, nuances autour des yeux et du nez, sourcils qui ne
   soient plus un trait peint (dense à la tête, effilé à la queue, bord adouci).
4. Le même modèle partout : cycliste assis, coureur, garage et vestiaire debout (`avatar*`, `runner*`,
   `garage*`, versions `-f`).

## Caractère (proposition de Claude, à valider sur les rendus)

- **Homme** : cycliste d'endurance d'une trentaine d'années, visage sec. Pommettes marquées, joue légèrement
  creusée dessous, mâchoire nette, menton franc qui avance de profil, nez droit à légère bosse, arcades présentes,
  sourcils bas et assez droits, paupière supérieure un peu couverte : un regard concentré, pas endormi.
- **Femme** : même sécheresse athlétique, pas un visage de poupée. Pommettes hautes, mâchoire fine mais dessinée,
  menton petit et net (pas pointu), nez droit plus fin, lèvres plus pleines, sourcils légèrement arqués, yeux un
  peu plus ouverts.
- Les deux gardent la couleur de peau actuelle (`skin` dans `asset-contract.ts`) ; les nuances s'y ajoutent.

## Non-objectifs

- **L'oreille ne change pas** (dit par Tom) : elle garde sa forme (`ear()`), sa place et sa taille ; seul son
  raccord au nouveau crâne est refait.
- Bras, mains, jambes, bassin, chaussures, vélo : inchangés.
- Casque, casquette, sangles, lunettes : inchangés dans leur dessin (voir contraintes).
- Coiffures : la coque courte de l'homme et la queue de cheval de la femme restent (ligne des cheveux à recaler
  sur le nouveau crâne si besoin), pas de nouvelle coiffure.
- Pas de visage réglable, pas de choix de visage au vestiaire, pas de nouvelle couleur de peau.

## Anti-objectifs (échec même si « ça marche »)

- Un visage « joli » mais sans personnalité, ou caricatural.
- Une retouche morceau par morceau qui laisse l'ensemble disparate : l'avatar se juge **en entier** (debout,
  à vélo, en course de profil et de dos), de près **et** à distance de jeu.
- Des formes plus belles en gros plan mais des ondulations, facettes ou taches sous la lumière du jeu.
- Une couture entre le buste et les bras, les jambes ou le cou.

## Contraintes

- **Rien ne bouge autour du visage** : centres des yeux (`EYE_C`), oreilles (`EAR_C`), front sous le bord du
  casque (z ≈ 107-110 mm), arête du nez là où les lunettes se posent, ligne des tempes où passent les branches et
  les sangles. Le casque, la casquette, les trois montures et les sangles doivent aller sans retouche. Si un
  point doit bouger, le dire et refaire l'ajustement concerné.
- Le crâne doit rester dans le casque et la casquette (aucun point de peau ou de cheveux ne traverse la coque).
- Une pose de référence par modèle : assis sur le vélo (buste incliné, `solvePose`), debout et en course
  (`solveBindPose`). Le buste doit tenir dans toutes les poses, avec la même cage.
- Zones de couleur du maillot inchangées : ourlet, bande claire sous les aisselles et ses filets, fermeture
  éclair, poches dorsales, col, manches. Le logo de poitrine et le nom dans le dos de la combinaison
  (`chest-logo-glb.test.ts`, combinaison de triathlon) doivent rester posés sur le tissu.
- Poids du squelette : la tête suit l'os `head`, le buste la chaîne bassin-colonne-poitrine-cou comme
  aujourd'hui ; aucune déformation nouvelle à l'animation.
- Budgets : la tête reste autour de 12 000 triangles, le corps autour de 18 000 (à revoir seulement si la
  qualité l'exige, en le disant) ; chaque `.glb` à ±5 % de sa taille actuelle (~520 Ko). Les `.glb` sont
  chargés à la demande : le budget de lancement (`tools/ci/bundle-budget.mjs`) ne doit pas bouger.
- Code : outils de génération dans `tools/assets/` ; si le rendu change (attribut de nuance de peau), la
  modification va dans `src/render/core/region-material.ts` et `asset-contract.ts`. Tests à côté.

## Approches considérées

- **A. Garder les formules (fonctions de distance) et tout resculpter.** Le moins de travail, rien d'autre ne
  bouge. Écartée : c'est l'outil qui a déjà donné deux fois le résultat actuel ; les transitions fines d'un
  visage (pommettes, coins de bouche, tempes) s'y règlent mal.
- **B. Cage de points modelée à la main, lissée par subdivision** — **retenue par Tom**. Une cage basse
  définition (quelques centaines de points sur les plans du visage et du buste) est subdivisée (Catmull-Clark) :
  la surface est harmonieuse par construction, le caractère se règle en déplaçant quelques points. La surface
  obtenue est convertie en distance signée et fondue avec le reste du corps comme aujourd'hui : pas de couture.
- **C. Sculpter dans Blender et importer.** Écartée : la piste MakeHuman/Blender a été abandonnée à la demande de
  Tom le 10/12.

## Ce qui est décidé

1. **Cage lissée** pour la tête (visage, crâne, mâchoire, cou jusqu'au col) et pour le buste (du bassin à la base
   du cou, épaules comprises), une cage par personnage (`m`, `f`) ; les valeurs vivent dans `figure.ts` ou des
   fichiers de cage voisins, à la place des paramètres de visage et de buste actuels.
2. Le résultat est **fondu dans les surfaces implicites existantes** (`Body`, `smin`) : la tête avec le cou et
   l'oreille, le buste avec le bassin, les bras, les jambes.
3. **Cage du buste dans le repère du tronc** : chaque point est exprimé le long de la colonne (abscisse, côté,
   avant), et suit la ligne de la colonne de la pose comme le tube actuel. Une seule cage pour assis, debout et
   course.
4. **Peau nuancée par sommet** : un attribut de teinte (rougeur des lèvres et des joues, ombre légère des
   paupières) que le matériau mélange à la couleur de peau ; sourcils dessinés à bord adouci.
5. **Rendus avant le code du jeu, validés par Tom à chaque étape** : tête nue d'homme (face, trois quarts,
   profil, comparés à des photos de référence), puis de femme ; puis bustes, de près et à distance de jeu ;
   enfin l'avatar entier dans les trois poses. Rendus avec `tools/preview` (`shot=close&focus=head`,
   `glasses=none`, `pale` pour juger le modelé), en page avant/après publiée pour Tom.
6. Une entrée de nouveauté (`improved`) : des visages et des silhouettes plus naturels.

## Choix de Claude (après relecture, à contester si besoin)

- **La cage fait les formes, pas les ouvertures.** Les volumes du visage (front, orbites, pommettes, joues, nez,
  bouche, menton, mâchoire) viennent de la cage. Les ouvertures fines, qui doivent tomber au millimètre sur des
  pièces fixes, restent des découpes locales dans la surface convertie : ouverture des paupières autour des globes
  (`eyeAperture`, `lidCrease`, bord où se posent les cils), narines, fente entre les lèvres. Ce n'est pas un retour
  à l'approche A : ce qui avait échoué, ce sont les grandes formes.
- **Yeux : on ouvre les paupières, on ne grossit pas les globes.** `EYE_C`, `EYE_R` et l'iris restent ; le regard
  « mi-clos » se corrige par l'ouverture et le pli de la paupière. Le dégagement des cils sous les trois montures
  n'a donc pas à être refait.
- **Cou : une cage à part, entre deux repères.** Ses anneaux du haut suivent le repère de la tête, ceux du bas le
  repère du tronc, avec un mélange progressif le long du cou : il reste juste assis (buste penché, tête relevée)
  comme debout. Sterno-cléido-mastoïdiens et nuque y sont modelés. La limite peau/maillot reste au col
  (`collarRim`), et les poids passent de la tête au cou comme aujourd'hui.
- **Épaules : la cage du buste s'arrête à l'acromion.** Elle porte clavicules, trapèzes en pente et haut du dos
  jusqu'au bout de l'épaule. Le deltoïde reste une forme à part, portée par le bras (il doit suivre trois poses de
  bras), mais elle est redessinée et sa fusion avec le buste revue. C'est la pente des trapèzes et la largeur qui
  corrigent les « épaules carrées ».

## Laissé au constructeur

- L'algorithme de subdivision, le nombre de niveaux, la conversion en distance signée (grille précalculée,
  arbre de volumes…), du moment que la surface reste lisse sous la lumière (critère existant : écart de normale
  ≤ 5° sur 90 % des triangles de la tête).
- La résolution d'extraction du buste (grille plus fine localement, ou extraction directe de la surface
  subdivisée) : mesurer d'abord ce qui fait onduler le buste.
- Le format des cages (tableaux de points et de faces dans le code, symétrie gauche-droite par construction).
- Les tests actuels de `head.test.ts` et `figure.test.ts` qui décrivent l'ancien modelé (lèvres, pli de paupière,
  relief du front) : les garder s'ils restent vrais, les réécrire en critères sur la nouvelle forme sinon.
- Les photos de référence (proportions de face et de profil, banques libres ou canons de dessin), jamais une
  personne reconnaissable.
- Scénarios de bout en bout : les modèles changent sans nouveau parcours ; vérifier que les scénarios qui
  montrent l'avatar (garage, vestiaire, sortie, course) passent sur les cinq profils.
