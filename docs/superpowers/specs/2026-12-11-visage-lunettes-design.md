# Visage et lunettes : quatre modèles au vestiaire

## Intention
Après les mains (PR #171), Tom veut le même saut de qualité sur le visage et les lunettes : partir du générateur existant (`tools/assets/head.ts`), sur des cotes réelles, juger en rendus avant/après. Et choisir ses lunettes au vestiaire parmi plusieurs modèles.

État de départ (rendus du 11/12) : verre plat et presque opaque, façon lunettes de chantier ; monture qui flotte au-dessus du verre ; branche courte qui ne rejoint ni le verre ni l'oreille ; lèvres à peine lisibles, ombres tachées autour de la bouche ; sourcils peints à plat. Le nez et l'oreille tiennent.

## Objectifs
1. **Quatre modèles de lunettes**, choisis au vestiaire et portés par le cycliste comme par le coureur à pied :
   - **Grand écran** (modèle d'origine) : un seul verre du sourcil au milieu de la joue, monture fine en haut seulement, branches qui passent sous le casque jusqu'aux oreilles.
   - **Demi-cerclée sport** : deux verres reliés au nez, monture sur le haut seulement.
   - **Rondes rétro** : petits verres ronds cerclés de métal, pont au nez, branches fines.
   - **Sans lunettes** : le visage à découvert.
2. **Le verre se lit comme un verre** : reflet marqué sur les bords, toutes les couleurs du vestiaire (ambré, bleu miroir, arc-en-ciel…) mises en valeur.
3. **Visage :** lèvres lisibles, plus de taches d'ombre autour de la bouche, sourcils en léger relief, yeux soignés (on les voit sans lunettes).

## Non-objectifs
- **L'oreille ne change pas** (dit par Tom).
- Le casque, la casquette, le corps, la posture : hors lot.
- Pas de texture : les détails restent dans la forme et les zones de couleur.

## Anti-objectifs
- Un visage « refait » qui ne ressemble plus au personnage que Tom a validé (silhouette du 04/12) : on affine, on ne change pas de tête.
- Des lunettes qui traversent la peau ou le casque, sous n'importe quel angle, sur le cycliste, le coureur et le personnage du garage.
- Une deuxième rangée au vestiaire ou un défilement sur iPhone : l'écran tient sur un écran ([[feedback-ecrans-sans-defilement]]).

## Contraintes
- Couches du projet : règles du vestiaire dans `src/domain/progress/wardrobe/`, rien dans `main.ts`.
- Une seule matière à zones par personnage (`RegionMaterial`), recoloriée en place : le choix des lunettes doit suivre le même chemin, sans recharger de modèle.
- Le catalogue des pièces reste hors du lancement (budget de 165 Kio presque plein) ; à vérifier avec `tools/ci/bundle-budget.mjs`.
- Poids des modèles : les trois paires de lunettes ensemble ne dépassent pas 6 000 triangles par personnage (ordre de grandeur de la tête : 12 000). À mesurer au banc de performance sur téléphone.
- Tests sur les cinq profils (desktop, mac, pixel9, iphone13, ipad) pour le vestiaire.

## Approches (choix de Tom : A)
- **A, retenue : un seul générateur de lunettes, chaque modèle décrit par son verre.** Un contour de verre dessiné à plat aux cotes réelles, posé sur une coque à courbure de verre de sport ; la monture suit exactement le bord du verre, les branches partent de la monture. Ajouter un modèle = ajouter un contour.
- B : chaque modèle en volume lisse, comme le visage. Jonctions douces, mais un verre de 2 mm exige un maillage très fin (lourd, bords flous), et un code par modèle.
- C : modèles faits dans Blender : écarté, Tom a abandonné cette voie le 10/12 pour repartir du générateur.

## Ce qui est décidé
### Vestiaire (domaine)
- Nouvel emplacement **« Lunettes »** (`eyewear`), placé juste avant « Verres » ; dans les emplacements du vélo et de la course. « Verres » garde la couleur : toute couleur va sur tout modèle, rien de ce qui est gagné ne se perd.
- Une pièce peut porter une **forme** en plus de ses couleurs : `Piece.shape?: { eyewear: 'shield' | 'half' | 'round' | 'none' }`. `paintsOf` a un pendant qui donne la forme portée (par défaut `shield`).
- Les pièces (mon choix, à corriger par Tom) :
  - « Sans lunettes » : donnée à tous (`base`), comme les gants gris : enlever ses lunettes n'est pas une récompense.
  - « Lunettes demi-cerclées » : pièce de niveau, insérée dans la liste des niveaux.
  - « Lunettes rondes » : pièce rare (niveau multiple de cinq), monture métal doré (la pièce peint aussi la zone `eyewear`, ajoutée aux zones peintes).
  - Le « Grand écran » est l'origine de l'emplacement (comme « Mains nues » pour les gants).
- Vignette de chaque modèle dans le vestiaire (`piece-art`).

### Rendu
- Les trois paires sont fabriquées dans chaque modèle (`avatar.glb`, `garage.glb`, `runner.glb`) ; chaque sommet de lunettes porte le numéro de son modèle. La matière masque les paires non portées (sommets ramenés à un point dans le nuanceur de sommets) : un seul appel de dessin, changement instantané, même chemin que la peinture (`paint`).
- La forme suit partout où la tenue est peinte aujourd'hui : sortie (`ride-view.ts`, cycliste et coureur), garage (`garage-view.ts`, `garage-rider.ts`, `garage-outside.ts`), scène du vestiaire (`rider-stage.ts`), portrait. Les autres coureurs gardent le modèle d'origine.
- Le verre reçoit un reflet de bord (effet de Fresnel teinté par le ciel, comme le liseré de contre-jour existant), propre à la zone `lens`.

### Méthode (comme les mains)
- Cotes et contours d'après des produits réels, photos de référence libres (Wikimedia Commons).
- Contrôles mesurés plutôt que réglages à l'œil : jour minimal entre verre et peau, branches posées sur le haut de l'oreille et sous le bord du casque, monture continue avec le bord du verre. Tests à côté du générateur (comme `hand.test.ts`).
- Rendus avant/après, de face, trois-quarts, profil, coureur et garage, sur une page claude.ai comme « Mains : avant / après ». Ordre : lunettes (grand écran), les deux autres modèles, le visage, puis le vestiaire. Tom juge chaque étape.

### Livraison
- Entrée de nouveauté : « Choisis tes lunettes » (nouveau), visage plus fin mentionné dans le texte.
- Scénario e2e du vestiaire étendu (emplacement Lunettes, porter « Sans lunettes », revenir à l'origine) sur les cinq profils, par la CI dans une PR vers main.

## Laissé au constructeur
- Cotes exactes de chaque contour et de la courbure ; nombre de triangles par modèle dans le plafond.
- La façon précise de masquer les paires non portées, tant que c'est un seul appel de dessin et sans rechargement.
- Le réglage du reflet du verre.
- Les détails du visage (volumes des lèvres, relief des sourcils, paupières), jugés sur rendus.
