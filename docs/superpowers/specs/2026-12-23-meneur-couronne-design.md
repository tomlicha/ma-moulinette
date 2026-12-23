# Repérer le meneur d'une séance de groupe dans la vue 3D

Date : 23 décembre 2026. Statut : **à valider**.

## Intention

En séance de groupe, le créateur choisit la route aux carrefours (docs/design/groupe.md). Les autres doivent le repérer d'un coup d'œil dans la vue 3D.

## Ce qu'on voit

1. **Couronne néon vide** au-dessus de la tête du meneur : un contour à trois pointes et base droite, orange vif `#FF5A1F`, cœur blanc, lueur, voile sombre léger pour rester lisible devant le ciel. Elle flotte doucement, face à la caméra, et grandit avec la distance.
2. **Étiquette du meneur** : son nom, précédé d'un médaillon orange à couronne. La distance s'affiche comme sur les autres étiquettes. Le désencombrement des noms ne la retire jamais.
3. **Meneur hors champ** : un seul chevron néon, même couleur, au bord de la zone libre de l'écran, du côté du meneur (en bas : derrière ; à gauche, à droite, en biais), avec son nom et la distance. Il glisse sans saut et ne recouvre aucun panneau.

## Quand

- Seulement pendant une séance de groupe qui roule, et seulement pour les membres qui **ne sont pas** le meneur.
- Si le meneur change (départ du créateur), la couronne passe au nouveau.
- Si la salle ne donne pas la position du meneur (déconnexion), ni couronne ni chevron.

**Le chevron sera rare.** Un membre à moins de 30 m de moi est dessiné à sa place dans le peloton, à côté de moi (`group-formation.ts`, `DRIFT_DISTANCE_M`). Le meneur ne sort donc du champ que s'il est séparé de moi : route ratée, décalage, retour après une coupure (ou quand c'est moi qui suis séparé).

## Hors périmètre

- Le mode « Suivre » (son « meneur » est un autre rôle).
- Changer la place du meneur dans le peloton : il garde celle de son rang d'arrivée.
- Couleur de maillot, contour du coureur, son, réglage pour masquer le marqueur.

## Approches

**Forme** (prototypes dans le moteur du jeu) :

| Piste | Verdict |
|---|---|
| Couronne dorée en 3D | Pas assez moderne |
| Contour du coureur, chevron en relief, halo | Plus modernes, mais une couronne dit mieux « meneur » |
| Couronne néon : chevron, **vide**, pleine | **La couronne vide est retenue** |
| Hors champ : pastille en bas, chevrons triples | Remplacés par **un seul chevron** qui fait le tour de l'écran |

**Construction** (choix de Claude) :

| Piste | Compromis |
|---|---|
| **Couronne dans la scène 3D (sprite), chevron et étiquette en HTML** (retenue) | La couronne a sa place en profondeur ; le chevron connaît les panneaux |
| Tout en HTML | Plus simple, mais la couronne paraît collée sur l'écran |
| Tout en 3D | Le chevron ne pourrait pas éviter facilement les panneaux HTML |

## Contraintes

- Couches `shared < domain < infra < app < ui, render` ; rien dans `main.ts` ; le branchement va dans `src/composition/`. La vue 3D reçoit le numéro du meneur, elle ne lit pas `GroupSession`.
- La place du chevron (cap, taille de l'écran, panneaux à éviter) est une règle pure avec son test.
- Une séance de groupe affiche le **HUD de séance**, plus chargé que celui de la sortie libre des prototypes : les panneaux à éviter se mesurent à l'écran, ils ne sont pas écrits en dur.
- Le moteur est `three/webgpu` avec repli WebGL : pas de `ShaderMaterial`.
- Une entrée dans `src/domain/whatsnew/catalog/`, et docs/design/groupe.md à compléter.
- Scénarios `tools/e2e/` sur les cinq profils (desktop, mac, pixel9, iphone13, ipad), meneur devant et meneur séparé.

## Repères tirés du prototype

- Dessin de la couronne sur un canevas 512 × 512, polygone fermé : (96,366) (72,150) (176,244) (256,112) (336,244) (440,150) (416,366). Traits : voile `rgba(12,8,28,.34)` de 58 px, néon orange de 34 px avec lueur, cœur blanc de 10 px.
- Taille : `k = borne(distance caméra / 8, 1, 5)`, sprite de `0,72 k` m, placé à `0,3 + 0,08 k + 0,34 × taille` m au-dessus de la tête, oscillation de `0,03 k` m.
- Chevron : 56 px, même néon. Direction : `atan2(x, -z)` du meneur dans le repère de la caméra (0° devant, 180° derrière).

## Laissé à la réalisation

- Épaissir le trait de la couronne de loin : à 55 m, dans le prototype, elle est fine.
- Seuils et lissage pour que le chevron et la couronne ne clignotent pas au bord de l'écran.
- Écriture de la distance au-delà d'un kilomètre (comme `formatGap`).
