# Accueil : le garage du coureur

Spécification de l'accueil en garage, proposée le 4 décembre 2026. **Rien n'est codé.** Ce fichier fixe la cible ; il remplacera [accueil-refonte.md](accueil-refonte.md) une fois livré.

- Maquettes (claude.ai, canevas privé) : [Accueil : le garage du coureur](https://claude.ai/artifact/E4hwUpJN1etR2v7iRHQANE). Ordinateur 1280 × 800 et iPhone 844 × 390, interactives : chaque objet s'ouvre, « Ajouter » envoie le personnage au placard. Elles sont dessinées à plat ; l'application sera en 3D.

## L'idée

L'accueil n'est plus une page de cartes : c'est **le garage du coureur**, une scène 3D où son personnage attend. Tout ce qu'il règle avant de rouler se voit dans la scène :

- **Le matériel** sort du placard : le home trainer (le vélo monté dessus) et le tapis s'installent dans le garage, la ceinture cardio se met sur le personnage, le capteur de foulée se clipse sur sa chaussure. Un appareil absent est dessiné en pointillés à sa place (« + Home trainer »).
- **Le parcours** choisi est une **affiche** au mur : son paysage, son nom, ses chiffres et son profil.
- **La séance** choisie, le personnage **l'écrit au tableau** : le nom, la durée, puis le profil par zones et la ligne de FTP, tracés au feutre. En sortie libre, le tableau est effacé.
- **Les connexions** (Strava, intervals.icu, Garmin Connect, TrainingPeaks) sont sur **l'ordinateur** du bureau : une coche s'allume à l'écran pour chaque service relié.

## Décisions

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-12-04 | Idée de Tom : le personnage dans son garage ; appareils, affiche du parcours, séance au tableau. | Rendre visible et vivant ce qui était une liste de réglages. |
| 2026-12-04 | **Vraie 3D**, pas une illustration. | Le personnage est le même que sur la route (avatar, tenue du vestiaire), et le garage peut s'animer. |
| 2026-12-04 | « Ajouter » un appareil : le personnage **va au placard** et en sort le matériel. | L'ajout devient un geste du personnage, pas un formulaire. |
| 2026-12-04 | **La scène est le seul composant de l'accueil** ; les connexions passent par un **ordinateur** dans le garage. | Plus de cartes, de colonnes ni de pastilles : on touche les objets. |

## Plan du garage

Vu de face, de gauche à droite (la caméra regarde le mur du fond, un peu en plongée) :

| Objet | Où | Ce qu'il montre | Toucher l'objet |
|---|---|---|---|
| **Placard** « Matériel » | à gauche, contre le mur | portes fermées ; ouvert : étagères et cartons | ouvre « Ton matériel » : les quatre appareils, « Ajouter » ou « Installé » |
| **Tableau blanc** | mur du fond, à gauche | la séance écrite au feutre, ou « Sortie libre » effacé | ouvre « Ta séance » : sortie libre et séances |
| **Tapis de course** | sous le tableau | s'il est ajouté ; sinon en pointillés | (voir « À décider » : choisir la course à pied) |
| **Personnage** | au centre, sous la lampe | sa tenue, la ceinture cardio, le capteur de foulée | ouvre « Ta fiche » : FTP, poids, vestiaire |
| **Affiche** | mur du fond, au centre | le parcours retenu | ouvre « Ton parcours » ; lien vers la carte du monde |
| **Vélo sur le home trainer** | au centre droit, sur un tapis de sol | s'il est ajouté ; sinon en pointillés | (voir « À décider ») |
| **Bureau, ordinateur** | à droite | une ligne par service, cochée s'il est relié ; une enveloppe s'il y a des nouveautés | ouvre « Tes connexions » ; l'enveloppe ouvre les nouveautés |
| **Étagère** | au-dessus du bureau | casque et bidon (décor ; plus tard, la tenue du vestiaire) | — |

Par-dessus la scène, seulement : la marque en haut à gauche et, en bas au centre, **« Rouler »** avec la ligne « Ta sortie » (parcours, séance). Les objets portent une étiquette discrète (« Tableau · séance ») : au survol sur ordinateur, toujours visible au premier lancement sur téléphone.

Les panneaux s'ouvrent **du côté opposé à l'objet** (placard et tableau : à droite ; affiche et ordinateur : à gauche), pour qu'on voie l'objet changer pendant qu'on choisit. Sur iPhone, le panneau est bord à bord (pas de carte flottante, pas de coins arrondis), avec les marges de l'encoche.

## Les gestes du personnage

Chorégraphie, sans jamais bloquer l'écran (on peut toucher autre chose pendant qu'il bouge ; le geste en cours s'achève ou s'interrompt proprement) :

| Déclencheur | Ce qu'il fait | Durée |
|---|---|---|
| Rien | debout, respire, regarde autour de lui ; de temps en temps un geste (ajuste sa ceinture, boit au bidon) | — |
| « Ajouter » un appareil | marche jusqu'au placard, ouvre la porte, sort le carton, revient ; l'appareil apparaît à sa place (le trainer sous le vélo, la ceinture sur lui) | ≈ 3 s |
| Appareil connecté par ailleurs (reconnexion au lancement, écran du garage) | apparaît directement, sans le trajet | — |
| Choisir une séance | se tourne vers le tableau, efface, écrit ; le profil se trace de gauche à droite | ≈ 3 s |
| Choisir un parcours | l'affiche est remplacée (décollée, la nouvelle posée) | ≈ 1 s |
| « Rouler » | monte sur le vélo, la caméra s'approche, fondu vers la sortie | ≈ 1,5 s |

**Bluetooth.** Un navigateur n'ouvre sa recherche d'appareils que pendant le geste de l'utilisateur : la fenêtre de recherche s'ouvre **dès le toucher de « Ajouter »**, et le personnage part au placard en même temps. Appareil trouvé : il revient avec. Recherche annulée ou échouée : il referme le placard, revient les mains vides, et le panneau dit pourquoi. Les règles de l'écran du garage ([accueil-appareils.md](accueil-appareils.md)) ne changent pas : il reste l'endroit des réglages fins (protocole, oubli, trainer simulé).

## Technique

- **Personnage** : `runner.glb` (le corps du cycliste, lié debout), déjà chargé pour la course à pied, avec la tenue du vestiaire. La marche existe (`WALK_SHAPE`, `run-pose.ts`) ; il faut ajouter des poses calculées de la même façon : debout au repos, bras tendu vers le placard, porter un carton, écrire au tableau (cinématique inverse du bras vers la pointe du feutre), monter sur le vélo.
- **Chorégraphie** : une classe pure dans `src/domain/` (file de gestes, positions, durées, interruption), testée seule ; la vue 3D ne fait que jouer ce qu'elle dit.
- **Décor** : pièces simples (boîtes, cylindres) à facettes, palette du jeu, éclairage chaud d'une lampe ; vélo `bike.glb` ; trainer et tapis modélisés simplement. Tableau et affiche : textures dessinées dans un canevas (le profil de la séance vient de `digestWorkout`, celui du parcours de `renderCourseSparkline`).
- **Poids et lancement** : le moteur 3D n'est **pas** dans le lancement (budget de 165 Kio) ; il se charge après le premier affichage, derrière une image fixe du garage. Le garage ne rend une image que quand quelque chose bouge (30 images/s au repos, rien quand l'onglet est caché ou pendant la sortie), et il libère le moteur quand on part rouler.
- **Accessibilité** : chaque objet est un vrai bouton posé sur la scène (nom et rôle lus par un lecteur d'écran) ; mouvements réduits : pas de trajet, l'appareil apparaît, le tableau s'écrit d'un coup.
- **Repli** : sans WebGPU ni WebGL2, ou sur un appareil trop lent, l'image fixe du garage reste, avec les mêmes boutons.

## Ce qui disparaît de l'accueil actuel

Les vignettes de parcours, la colonne des séances, la carte « Ta sortie » séparée, les pastilles Appareils, coureur et Strava de l'en-tête, la barre d'icônes de navigation de l'iPhone. Leurs fonctions passent par les objets (tableau ci-dessus). L'écran Séances (bibliothèque, éditeur) reste, ouvert depuis le panneau du tableau (« Toutes les séances », « + Créer »).

## Lots

1. **Garage 3D fixe** : pièce, objets, personnage au repos, objets touchables et panneaux ; appareils, affiche et tableau suivent l'état (sans animation). Remplace l'accueil sur les cinq appareils.
2. **Gestes** : chorégraphie, marche au placard et ajout par Bluetooth, écriture au tableau, changement d'affiche.
3. **Ordinateur** : connexions, enveloppe des nouveautés ; « Rouler » qui monte sur le vélo.

Chaque lot : scénario de bout en bout sur desktop, mac, pixel9, iphone13, ipad ; une entrée de nouveauté au lot 1 (puis modifiée).

## À décider

- **Vélo ou course à pied** : toucher le vélo ou le tapis pourrait choisir le sport (« Rouler » devient « Courir »). Aujourd'hui l'interrupteur est sur l'écran du garage.
- **Rouler avec d'autres** (pastille « En ligne ») et la mise à jour : la porte du garage (on voit passer les autres dehors) ? une pastille discrète ?
- **Le personnage** : `runner.glb` porte une casquette et des chaussures de course ; au garage, faut-il la tenue de vélo (`avatar.glb`, lié en position de pédalage, à relier debout) ?
