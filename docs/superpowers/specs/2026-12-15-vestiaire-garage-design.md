# Le vestiaire dans le garage

Conception du 15 décembre 2026. Fait évoluer le vestiaire et le mur des défis ([defis.md](../../design/defis.md)) et le garage de l'accueil ([accueil-garage.md](../../design/accueil-garage.md)) ; ces deux fichiers seront mis à jour avec le code.

## L'intention

Le vestiaire est aujourd'hui une boîte de dialogue plein écran ouverte depuis la Progression : cartes crème sur fond uni, un coureur 3D immobile sur fond transparent, tourné à la main. Tom le trouve **trop statique** et veut qu'il soit **dans la continuité du monde** : le garage est une scène 3D vivante où son personnage attend, marche, écrit au tableau et part sur la route sans écran de chargement. Le vestiaire doit être un endroit de ce même monde, pas un écran à part : on s'habille chez soi, et le personnage qu'on habille est celui qui vit dans le garage.

Les défis suivent : ils deviennent une **vitrine** du garage, à la place de l'étagère à trophées.

## Objectifs

- Changer de tenue dans le garage, sur le personnage vivant, qui réagit aux pièces qu'on lui met.
- Voir ses défis comme des objets du garage : une vitrine qu'on approche.
- Libérer la place du placard, devenu peu utile, pour une penderie qui dit « ici, je m'habille ».

## Hors du champ

- Les pièces en objets 3D qu'on décroche (penderie où chaque cintre est une pièce) : approche B écartée pour l'instant, voir plus bas.
- Les règles du vestiaire et des défis (niveaux, choix d'une pièce, calcul des défis, une tenue par sport) : inchangées.
- La tenue vue par les autres coureurs (morceau 3 de defis.md).
- La découverte de fin de sortie et le bandeau en route : inchangés.

## À ne pas faire

- Un écran à part avec le garage flou derrière : c'est ce que Tom ne veut plus.
- Un garage plus lent : au repos, toujours aucune image dessinée ; le chargement du garage ne grossit pas de façon sensible ; le budget de lancement (165 Kio) n'est pas touché, tout passe par `garage-kit`.
- Un défilement : tout tient sur un écran, y compris sur iPhone 844 × 390 plein écran.
- Perdre une fonction : sans garage (ancien menu, appareil sans 3D), tout reste faisable.

## Décisions de Tom (15/12)

| Décision |
|---|
| Le vestiaire est **dans le garage même** : la caméra vient au personnage, un panneau s'ouvre sur le côté (approche A). |
| Les défis sont **en vitrine** dans le garage. |
| Une **penderie** entre dans le garage ; le **placard disparaît**. |
| Le matériel (les appareils, « Ajouter ») s'ouvre **en touchant le vélo ou les chaussures** (l'objet ou sa pastille). |
| Livré en **deux PR** : 1) penderie, vestiaire, matériel déplacé ; 2) vitrine. |
| Les pièces offertes d'un niveau **s'essaient** sur le personnage avant d'être prises. |
| Un interrupteur **Vélo / Course** dans le panneau du vestiaire. |

## Approches considérées

| | Approche | Gagne | Perd |
|---|---|---|---|
| **A, retenue** | La caméra vient au personnage, qui s'avance au milieu du garage ; panneau sur le côté avec les emplacements et les pièces en pastilles. | Même monde, même personnage vivant ; rien de lourd à charger (personnage et vélo déjà là). | Les pièces restent des pastilles dans un panneau. |
| B | Penderie 3D où chaque pièce est un objet qu'on touche, que le personnage décroche et enfile. | Le plus spectaculaire. | Un modèle par type de pièce, une penderie illisible quand on possède beaucoup, du poids et de la lenteur sur téléphone. Peut venir plus tard par touches. |
| C, écartée | Garder le dialogue actuel, garage flou derrière. | Peu de travail. | Reste un écran à part : ne répond pas à la demande. |

Pour le matériel, trois places ont été pesées (sur l'ordinateur, un meuble à deux moitiés, une étagère murale) ; Tom a choisi le vélo et les chaussures eux-mêmes.

## Ce qu'on voit

### Le garage au repos

Il change peu : la **penderie** prend la place du placard contre le mur de gauche, la **vitrine** celle de l'étagère (PR 2). Le reste (affiche, tableau, porte, vélo, chaussures, bureau, personnage adossé) ne bouge pas.

**La penderie** *(proposition, à valider sur rendus)* : même encombrement que le placard (`OBJECTS.locker`), une armoire en bois à facettes dans la palette du garage, **portes entrouvertes** sur une tringle où pendent trois ou quatre maillots à leurs cintres, aux couleurs de maillots que le coureur possède (ceux d'origine s'il n'en a pas). Le casque et le bidon restent posés dessus. Étiquette : « Penderie · tenue », bouton lu « La penderie : ta tenue ».

### Ouvrir le vestiaire

Entrées : toucher la penderie ; « Vestiaire » (ou « Ma tenue ») de l'écran Progression quand le garage est là (la Progression se ferme, le garage ouvre le vestiaire).

1. Le personnage va à la penderie, en ouvre les portes (le geste et la porte du placard d'aujourd'hui, `reach` + ouverture) ; le panneau s'ouvre **sans l'attendre**, comme les autres.
2. Il s'avance **au milieu du garage, face à la caméra** (un nouvel emplacement du plan, libre du banc, des chaussures et du vélo) ; la penderie se referme derrière lui.
3. La caméra **glisse vers lui** (≈ 1 s, `blendFrames`) : un plan en pied, cadré dans la partie de l'écran que le panneau laisse libre (à gauche du panneau, qui s'ouvre à droite).

Pas pendant un départ (comme les autres objets).

### Le panneau du vestiaire

À droite, comme celui du tableau ; sur iPhone bord à bord, sans coins arrondis, avec les marges de l'encoche. Sans défilement. Contenu repris de « Ma tenue » (`closet-model.ts`, même logique, nouvelle Vue) :

- en tête : « Ma tenue », le niveau, Homme / Femme ;
- les **emplacements** du sport (onglets ou liste compacte, avec le nombre de pièces) ;
- les **pièces** de l'emplacement en pastilles, par pages (« Origine » ou « Mains nues » en premier) ;
- **« 1 pièce à choisir »** quand un niveau attend : les trois pièces offertes remplacent la grille. **Toucher une offre l'essaie** sur le personnage (avec son geste ; caméra sur le vélo pour une pièce du vélo), sans rien enregistrer. « Je la prends » la garde ; « Plus tard » ou la fermeture du panneau remet la tenue d'avant ;
- **Vélo / Course** : un interrupteur dans l'en-tête, à côté de Homme / Femme. Il change le sport du garage (le même que celui au-dessus de « Rouler ») ; le cycliste et le coureur à pied s'échangent sur place, au milieu du garage, et les emplacements suivent. Absent pendant un départ ;
- la croix et Échap ferment.

**Pas de voile** *(choix de conception)* : contrairement aux autres panneaux, la scène n'est pas assombrie (on regarde le personnage). Glisser sur lui le fait tourner ; un toucher bref sur la scène hors du personnage ferme, comme le voile d'aujourd'hui (un glissement de plus de quelques pixels n'est pas un toucher). Même règle pour la vitrine ; les panneaux de matériel gardent le voile.

Sur iPhone (844 × 390), le panneau prend environ la moitié droite ; le personnage reste visible en entier dans la moitié gauche. Sur ordinateur et iPad, environ un tiers.

### Le personnage pendant qu'on l'habille

- **Vivant** : il respire, déplace son poids d'une jambe sur l'autre, jette des coups d'œil (vers la caméra, vers le panneau). C'est le seul moment où le garage dessine en continu au repos : tant que le vestiaire est ouvert, et seulement alors.
- **Une pièce portée se voit aussitôt** (il est déjà peint en direct par la tenue) et il fait **un petit geste** selon l'emplacement *(proposition)* : maillot, cuissard ou short : tire sur le bas du maillot ; casque ou casquette : y porte la main ; lunettes et verres : les ajuste ; chaussures ou chaussettes : regarde ses pieds ; gants : se frotte les mains. Un geste en cours s'interrompt proprement si on en demande un autre.
- **Glisser sur lui le fait tourner** sur place (un degré par pixel, comme `ClosetTurn`) ; il revient de face à la fermeture. Les flèches ‹ › du miroir actuel restent pour le clavier.
- **Homme / Femme** : il change sur place, au même endroit, dans la même tenue (`GarageRider.setModel` le fait déjà).

### Les pièces du vélo

Choisir un emplacement du vélo (cadre, guidoline, selle, pneus) **fait glisser la caméra vers le vélo** sur son support ; le personnage se tourne vers lui. Revenir à un vêtement ramène la caméra sur lui.

### En mode Course

C'est le coureur à pied (`runner.glb`) qui s'avance, dans sa tenue de course, avec les six emplacements de la course. Pas de vélo à cadrer. Basculer dans le panneau échange les personnages sur place (`runner.glb` chargé à la demande, le précédent reste montré le temps du chargement).

### Fermer

La caméra recule au plan du garage, le personnage retourne s'adosser au mur. La tenue est gardée à chaque pièce, comme aujourd'hui.

### Le matériel, sur le vélo et les chaussures

- **Toucher le vélo** (ou sa pastille) : le personnage y va ; le panneau **« Matériel vélo »** s'ouvre, avec le home trainer et la ceinture cardio.
- **Toucher les chaussures** (ou leur pastille) : il y va ; le panneau **« Matériel course »** s'ouvre, avec le tapis, le capteur de foulée et la ceinture cardio.
- Le contenu de chaque ligne est celui du placard d'aujourd'hui (`GarageLockerView` : « Ajouter » ou « Installé », nom de l'appareil, lien vers l'écran Appareils pour les réglages fins).
- **« Ajouter »** : la recherche Bluetooth s'ouvre dès le toucher (geste de l'utilisateur), le personnage **se penche sur l'objet** ; trouvé : l'appareil apparaît (pastille verte, ceinture sur lui, capteur clipsé). Annulé ou échoué : il se relève, le panneau dit pourquoi. Le trajet au placard et le carton disparaissent.
- Toucher le vélo ou les chaussures **ne choisit plus le sport** : l'interrupteur Vélo / Course (13/12) s'en charge.

### La vitrine des défis (PR 2)

- **Une vitrine vitrée remplace l'étagère à trophées**, avec **une place par défi** (22 aujourd'hui ; le nombre suit le catalogue). Un défi réussi : sa coupe dorée (légendaire), argentée (rare) ou sa médaille (ordinaire). Un défi caché : une forme voilée et « ? ». De loin, elle brille d'autant plus qu'elle est remplie.
- **La toucher** : le personnage s'en approche et la regarde ; la caméra **monte vers elle** jusqu'à rendre les places lisibles ; le panneau s'ouvre avec « Défis », « 6 sur 22 », et la place choisie : énigme et barre d'avancement (défi caché), ou nom, date, pièce gagnée et points (défi réussi).
- **Toucher une place** (vrais boutons posés sur la vitrine, comme les objets du garage) la met en avant (elle s'éclaire) et l'affiche dans le panneau. Clavier : flèches entre les places.
- Entrées : la vitrine ; « Défis » de la Progression quand le garage est là.
- **Emplacement et taille** : au-dessus du tableau, l'étagère n'a que 1,14 × 0,4 m. **Tranché par Tom le 15/12/2026 sur rendus** (murale au-dessus du tableau, meuble sur pied devant l'affiche, armoire contre le mur de droite) : **murale au-dessus du tableau, compacte** — de la largeur du tableau, deux rangées de 11 ; la caméra monte vers elle pour rendre les places lisibles.

### Sans garage

En ancien menu, sur un appareil qui ne dessine pas la 3D, ou garage en échec (`data-garage='failed'`) : la Progression ouvre « Ta tenue » **avec le même panneau qu'au garage** sur un écran à part (le coureur à gauche ; `ui/progress/wardrobe-screen.ts`, revu le 2 janvier 2027 à la demande de Tom : un seul menu) et l'écran du mur des défis. Le repli des objets en rangée de boutons gagne « Penderie » et « Vitrine » et ouvre ce même écran.

## Mouvements réduits et appareil qui peine

Comme le reste du garage : pas de trajet, la caméra **coupe** au lieu de glisser, le personnage est déjà au milieu, les gestes ne se jouent pas (la pièce apparaît). En rendu léger (CI, GPU logiciel), même chose : aucune animation continue. Les e2e vérifient donc le panneau, les cadrages finaux et la tenue, pas les mouvements.

## Technique (les grandes lignes ; le détail est au constructeur)

- **Plan** (`domain/garage/layout.ts`) : `locker` devient la penderie (`wardrobe`) ; un emplacement `dressing` au milieu, face à la caméra ; la vitrine remplace `trophies` (PR 2) ; un emplacement devant le vélo et devant les chaussures pour s'y pencher.
- **Metteur en scène** (`domain/garage/director.ts`) : l'aller au milieu et le retour ; les gestes d'habillage et le penché sur un objet, comme nouveaux actes, interruptibles ; testés seuls.
- **Caméra** (`render/garage/garage-camera.ts`) : cadrages « personnage », « vélo », « vitrine », calculés selon la forme de l'écran et la place prise par le panneau (sans three.js, testés seuls), enchaînés par `blendFrames`.
- **Pose** (`render/riders/garage-pose.ts`) : respiration, poids d'une jambe sur l'autre, gestes d'habillage ; rotation sur place.
- **Cadence** (`app/garage-stage.ts`) : images en continu seulement vestiaire ouvert ; sinon la règle d'aujourd'hui (aucune au repos).
- **Panneaux** (`ui/home/garage-panels.ts`) : `locker` devient deux panneaux de matériel (vélo, course) et s'ajoutent `wardrobe` et, en PR 2, `showcase` ; les Vues réutilisent `closet-model.ts` et `GarageLockerView`.
- **Progression** (`composition/progress-kit.ts`) : `openCloset` passe par le garage quand il est affiché, sinon l'écran actuel ; `w.challenges.open` de même.
- **Penderie et vitrine** : maillages simples à facettes, fusionnés avec la pièce (`mergeStatic`) sauf ce qui change (maillots, trophées) ; mesures avant / après avec le skill `scenes-animees` (garage-bench et `tools/perf/garage-page.cjs`), résultat dans `docs/performance.md`.
- **Le miroir du vestiaire** (`render/riders/rider-stage.ts`) ne sert plus qu'à « Ta tenue » sans le garage.

## Tests

- **E2e, cinq profils** (desktop, mac, pixel9, iphone13, ipad) : `garage.cjs` s'étend (penderie → vestiaire : panneau ouvert, une pièce portée et gardée après fermeture et rechargement, Homme / Femme, Vélo / Course dans le panneau, emplacement du vélo, essai d'une offre puis « Plus tard » (tenue d'avant) et « Je la prends » ; vélo et chaussures → matériel, « Ajouter » avec le trainer simulé ; vitrine en PR 2 : places, défi réussi et caché, clavier) ; `progress.cjs` vérifie que « Vestiaire » et « Défis » mènent au garage, et garde l'écran actuel en ancien menu. Rien ne dépasse de l'écran, iPhone 844 × 390 plein écran.
- Unitaires : plan, metteur en scène, cadrages, modèle des places de la vitrine.

## Nouveautés

- PR 1 : une entrée `improved`, « Le vestiaire s'ouvre dans ton garage » (ton personnage s'avance, tu l'habilles en le voyant bouger), `target` vers la penderie, `featured`.
- PR 2 : une entrée `new`, « La vitrine de tes défis ».

## Lots

1. **PR 1** : penderie à la place du placard, vestiaire dans le garage (caméra, personnage vivant, gestes, vélo, course, Homme / Femme, choix de niveau), matériel sur le vélo et les chaussures, Progression → garage, repli.
2. **PR 2** : vitrine des défis.

Avant le code de chaque lot : **rendus de la penderie (lot 1) et de la vitrine (lot 2) montrés à Tom** dans la vraie scène (`tools/preview`), de près et à distance de jeu. *(Choix de conception)* Seul le meuble attend cet accord : le reste du lot avance en parallèle (vestiaire, caméra, matériel, Progression, repli), la penderie se branche à la fin. Si Tom refuse un rendu, on en refait d'autres ; on ne revient pas au placard.

**Entre les deux PR** *(choix de conception)* : l'étagère et « Défis » ouvrent encore le mur actuel ; quand le garage est là, l'onglet « Ma tenue » de cet écran mène au vestiaire du garage (il ferme l'écran), pour qu'il n'y ait qu'un vestiaire.

## Laissé au constructeur

- Les durées exactes, l'amplitude de la respiration, le choix précis des gestes (dans l'esprit ci-dessus).
- La forme des emplacements dans le panneau (onglets ou liste), tant que tout tient sans défilement.
- Le nom du nouvel emplacement et des panneaux dans le code.

## À vérifier sur l'appareil

Les glissements de caméra, la respiration et les gestes (Playwright rend sans vrai GPU, le garage y est immobile) ; la fluidité vestiaire ouvert sur Pixel 9, iPhone 13, iPad ; la recherche Bluetooth pendant que le personnage se penche (Chrome Android, Bluefy).
