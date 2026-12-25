# Le garage et son menu

25 décembre 2026. Taille : projet, en trois lots. Piste B choisie par Tom sur [maquettes cliquables](https://claude.ai/artifact/UmkFGEj9ASSwiaZcEy9kwi). Modifie le [garage](../../design/accueil-garage.md), à mettre à jour avec le code.

| Téléphone | Ordinateur |
|---|---|
| ![Téléphone](../../design/captures/garage-et-menu/telephone.jpg) | ![Ordinateur](../../design/captures/garage-et-menu/ordinateur.jpg) |

## Intention

Tom aime le garage, mais le trouve « parfois peu intuitif » : un nouveau ne sait pas quel menu se cache où. **On doit savoir quoi faire dès la première image, et trouver chaque menu sans fouiller le décor.**

**Ce qui coince** (captures du 25 décembre, 844 × 390 et 1280 × 800) :

- « Rouler » est grisé sans dire pourquoi ; il faut le toucher pour apprendre qu’il manque le home trainer.
- Les étiquettes nomment le meuble (« Penderie », « Vitrine »), pas ce qu’on y fait ; « À brancher » y est deux fois, sans dire quoi.
- Neuf étiquettes de même poids ; « Séances » tombe sur la vitrine.
- Le parcours se change à deux endroits ; sur téléphone, « Ancien menu » n’est qu’une icône.

**But** : le bas sert à partir, le haut à tout le reste ; le garage reste entier et touchable.
**Hors sujet** : l’ancien menu, l’écran Sortie, la carte des parcours, le contenu des panneaux, une visite guidée, la place de « Dernière sortie » (elle reste dans l’ordinateur).
**Raté si** : un nouveau ne trouve pas comment brancher son home trainer ; une fonction d’aujourd’hui devient introuvable ; les barres cachent le personnage ou le vélo sur téléphone ; le garage met plus de temps à s’afficher.

## Façons de faire envisagées

| | Façon | Ce qu’on échange |
|---|---|---|
| A | Le garage qui parle : tout dans la scène, étiquettes claires, un seul bouton orange | rien de posé en plus ; il faut encore chercher dans le décor |
| **B** | **Le garage et son menu : la sortie en bas, un menu fixe en haut** | tout se trouve d’un coup d’œil ; deux barres sur la scène |
| C | Accueil classique, le garage en fenêtre | le plus simple à lire ; le garage devient un décor |

**Retenu : B** (Tom, 25 décembre). Cela revient sur « la scène est le seul composant de l’accueil » (4 décembre).

## La barre du bas : ta sortie

De gauche à droite : l’interrupteur vélo / course, trois cases, le grand bouton.

| Case | Elle montre | La toucher |
|---|---|---|
| **Parcours** | son nom, « 16,0 km · +370 m » | la carte des parcours |
| **Séance** | son nom, sa durée et sa puissance ; « Aujourd’hui » si elle est prévue ce jour ; sinon « Sortie libre, sans consigne » | « Ta séance » |
| **Home trainer** (vélo) ou **Tapis** (course) | « À brancher », « Connexion… » ou « Connecté » | le matériel de ce sport |

Une case prête porte une coche verte. Celle qui manque est cerclée d’orange, la seule de la barre.

**Le grand bouton dit toujours la prochaine étape, et n’est plus jamais grisé sans raison écrite :**

| État | Bouton | Effet |
|---|---|---|
| Rien de branché | « Brancher » | ouvre le matériel, où « Ajouter » lance la recherche Bluetooth |
| Connexion en cours | « Connexion… » | attend |
| Prêt | « Rouler » ou « Courir » | le départ actuel, inchangé |
| Sortie en cours | « Reprendre » (« Rouler » aujourd’hui) | la reprend |
| Appareil connu, mais éteint | « Brancher » (case « À allumer ») | ouvre le matériel : la recherche en arrière-plan ne finit jamais, « Connexion… » bloquerait |

Aucun autre blocage n’existe aujourd’hui : seul un appareil absent empêche de partir.

- En course, un capteur de foulée suffit, comme aujourd’hui : la case dit alors « Capteur de foulée · Connecté ».
- Les flèches ‹ › quittent la barre ; elles restent sur l’affiche.
- Au départ, la barre garde ce qu’elle fait aujourd’hui (ce qu’on attend, « Annuler ») et les cases s’effacent.

## Le menu du haut

Cinq entrées, une icône **et** un mot, toujours visibles à droite :

| Entrée | Ouvre | L’objet qui ouvre la même chose | Signe |
|---|---|---|---|
| **Amis** | ce qu’ouvre la porte (« Avec les amis » de la [PR 300](https://github.com/tomlicha/ma-moulinette/pull/300)) | la porte | le nombre d’amis en sortie ; un point pour un rendez-vous du jour |
| **Défis** | la vitrine | la vitrine | |
| **Tenue** | le vestiaire | la penderie | un point s’il y a une pièce à choisir |
| **Moi** | « Ma fiche », avec une ligne « Niveau 1 · 100 points avant le niveau 2 » qui mène à la progression | le personnage | le numéro du niveau |
| **Réglages** | un petit panneau, ci-dessous | | un point pour des nouveautés non lues |

**Réglages** : « Comptes reliés » (l’écran de l’ordinateur), « Appareils » (l’écran Appareils), « Nouveautés », « Ancien menu ».

- L’entrée et l’objet mènent au même endroit, avec la même caméra et les mêmes gestes. À la fermeture, le focus revient là d’où l’on vient.
- Disparaissent du haut de l’écran : la pastille du coureur et « Ancien menu ». La pastille « Mise à jour » reste, à côté de la marque, seulement quand il y en a une.
- Le menu s’efface au départ et quand un panneau le couvre.

## La scène

- **Plus d’étiquettes au repos.** À la souris et au clavier, l’étiquette apparaît sur l’objet visé et dit la fonction : « Tenue », « Défis », « Séance », « Parcours », « Amis », « Moi », « Comptes reliés », « Home trainer », « Tapis ».
- Restent toujours visibles : les noms des amis et l’enseigne de la porte (PR 300), les pastilles du vélo et des chaussures, l’enveloppe des nouveautés.
- Tous les objets restent touchables. Sur téléphone, la barre couvre les chaussures : l’interrupteur et la case « Tapis » les remplacent, et leur bouton caché ne prend pas le focus.
- La caméra ne change pas, sauf si le vélo ou les pieds du personnage passaient sous la barre sur l’un des cinq appareils.

## Les panneaux (lot 3)

- Le titre dit la fonction ; les surtitres de meuble (« Le tableau », « Le vélo ») disparaissent.
- La croix est au même endroit et de la même taille partout ; sur un même appareil, les panneaux de droite ont la même largeur, sauf si leur contenu n’y tient pas.
- La carte des parcours et l’écran de l’ordinateur gardent leur plein cadre.

## Cas particuliers

- **Pendant le chargement de la scène** : la barre est utilisable tout de suite, le menu dès que le garage est chargé.
- **Sans scène 3D** : la rangée de boutons de repli reste, avec les mots du menu ; sans elle, l’écran serait vide. Tout reste atteignable. Si le garage lui-même ne se charge pas, la pastille « Ancien menu » revient en haut.
- **Sans compte** : tout est là ; « Amis » dit de relier son compte, comme la porte.
- **Ancien menu** : rien ne change.
- **Fenêtre étroite** : la barre passe sur deux lignes, le bouton en dessous ; les mots du menu restent.

## Technique

- **Prochaine étape** : règle pure dans `domain/garage/` (sport, états des appareils, blocage, sortie en cours → cases et bouton), testée seule. `HomeView` l’affiche ; le bouton signale son intention.
- **Menu** : une Vue dans `ui/home/` qui signale l’entrée choisie ; `composition/garage-kit.ts` l’envoie vers le même `pick` que les objets.
- **Budget de lancement** : le JS est à 166,3 Kio sur 167. Le menu, les Réglages et leur style se chargent avec le garage, pas au lancement. Seule la barre peut peser sur le lancement ; dépasser le budget est une décision de Tom.
- Les boutons `home-course-prev` et `home-course-next` restent dans la page : l’affiche, l’ancien menu et des scénarios s’en servent.

## Lots (une PR chacun)

1. **La barre** : cases, coches, bouton « Brancher ». Part de `main`.
2. **Le menu** : cinq entrées, Réglages, étiquettes retirées. Construit sur la PR 300 et le lot 1.
3. **Les panneaux** : titres, croix et largeurs.

Tom essaie chaque lot sur son aperçu avant le suivant ; ses remarques passent d’abord.

## Vérifications

- Tests unitaires : prochaine étape (chaque état, vélo et course), correspondance entre menu et objets.
- Scénario `garage` : au premier lancement, « Brancher » puis « Ajouter » en deux touchers ; chaque entrée ouvre et ferme le bon panneau ; rien ne se chevauche ; cibles de 44 px au moins. Adapter aussi `run`, `progress`, `levelup`, `runzones`, `lastride`, `carte`, `calendar`, `app`, `autostart`, `alpe`, `tremblant` et `montreal`, qui touchent les éléments déplacés.
- Joués par la CI sur desktop, mac, pixel9, iphone13 et ipad. La recherche Bluetooth se vérifie sur un vrai appareil.
- Apparence en captures (skill `design-iteratif`), 844 × 390 d’abord ; `npm run budget`.
- Nouveautés : « Ta sortie en un coup d’œil » (lot 1), « Un menu au garage » (lot 2) ; rien pour le lot 3 s’il ne se remarque pas.

## Mes choix, à corriger

- Le niveau reste visible, sur l’icône « Moi ».
- « Brancher » ouvre le matériel au lieu de lancer tout de suite la recherche : on y voit aussi la ceinture cardio.
- Pas de visite guidée : si la barre et le menu ne suffisent pas, on en reparle après le lot 2.

## Laissé à la construction

Tailles au pixel, dessin des icônes, animation du bouton quand le home trainer se branche, découpage des classes.
