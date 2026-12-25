# Accueil : le garage du coureur

Spécification de l'accueil en garage, proposée le 4 décembre 2026, livrée depuis (#139) puis revue le 9 décembre : porte levée sur la route, verrière, vélo et chaussures prêts à sortir ([spec](../superpowers/specs/2026-12-09-garage-porte-ouverte-design.md)).

- Maquettes (claude.ai, canevas privé) : [Accueil : le garage du coureur](https://claude.ai/artifact/E4hwUpJN1etR2v7iRHQANE). Ordinateur 1280 × 800 et iPhone 844 × 390, interactives : chaque objet s'ouvre, « Ajouter » envoie le personnage au placard. Elles sont dessinées à plat ; l'application sera en 3D.

## L'idée

L'accueil n'est plus une page de cartes : c'est **le garage du coureur**, une scène 3D où son personnage attend. Tout ce qu'il règle avant de rouler se voit dans la scène :

- **Le matériel** se lit sur les objets : le vélo et les chaussures sont toujours là, leur pastille verte dit que le home trainer ou le tapis est connecté (grise : à brancher) ; la ceinture cardio se voit sur son affiche mais pas sur le personnage (elle est sous le maillot), le capteur de foulée se clipse sur sa chaussure.
- **Le parcours** choisi est une **grande affiche** au mur, façon affiche rétro : son relief en paysage, son nom, ses chiffres, et deux flèches ‹ › pour en changer ; la toucher ouvre la **carte des parcours**.
- **La séance** choisie, le personnage **l'écrit au tableau** : le nom, la durée, puis le profil par zones et la ligne de FTP, tracés au feutre. Une séance prévue aujourd'hui est choisie d'office (« Aujourd’hui » en tête du tableau, « Prévu aujourd’hui » sur « Ta sortie ») ; un choix fait à la main l'emporte jusqu'au lendemain. En bas, la suivante des sept prochains jours : « puis mar. 29 : Seuil » ([spec](../superpowers/specs/2026-12-24-garage-tableau-porte-amis-design.md)).
- **Les connexions** (Strava, intervals.icu, Nolio, TrainingPeaks, Final Surge, Garmin Connect) sont sur **l'ordinateur** du bureau. De loin, son écran montre le trajet en miniature (un trait vert par service relié) ; au toucher, la caméra s'en approche et on voit d'où viennent les séances, où repartent les sorties, et on relie d'un geste ([ordinateur.md](ordinateur.md)).

## Décisions

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-12-04 | Idée de Tom : le personnage dans son garage ; appareils, affiche du parcours, séance au tableau. | Rendre visible et vivant ce qui était une liste de réglages. |
| 2026-12-04 | **Vraie 3D**, pas une illustration. | Le personnage est le même que sur la route (avatar, tenue du vestiaire), et le garage peut s'animer. |
| 2026-12-04 | « Ajouter » un appareil : le personnage **va au placard** et en sort le matériel. | L'ajout devient un geste du personnage, pas un formulaire. |
| 2026-12-04 | **La scène est le seul composant de l'accueil** ; les connexions passent par un **ordinateur** dans le garage. | Plus de cartes, de colonnes ni de pastilles : on touche les objets. |
| 2026-12-04 | Toucher **le vélo ou le tapis choisit le sport** (« Rouler » ou « Courir ») ; absent, il mène au placard. | Le choix se fait sur l'objet, plus sur l'écran des réglages. |
| 2026-12-04 | **La porte du garage** mène à « Rouler avec d'autres » (elle se relève quand d'autres roulent) ; la mise à jour reste une petite pastille. | Dehors, les autres roulent : l'image dit d'elle-même où les trouver. |
| 2026-12-04 | Le personnage porte **la tenue de vélo** : le cycliste (`avatar.glb`) lié debout, `garage.glb`. | C'est le même que sur la route, casque compris. |
| 2026-12-04 | Au repos, il est **adossé au mur** entre le tableau et l'affiche, bras et chevilles croisés, et **regarde à gauche puis à droite** de temps en temps (Tom : « complètement raide » debout au centre). | Détendu, et il ne cache plus ni le tableau ni l'affiche. |
| 2026-12-04 | **La porte passe au mur du fond** et se lève au toucher sur les amis dehors ; le bureau avance à droite. | Demande de Tom ; sur le mur de côté, vu de profil, on ne voyait rien dehors. |
| 2026-12-04 | Tout dans **une seule PR** (#139) : les trois lots. | Demande de Tom. |
| 2026-12-24 | **Le calendrier quitte le mur** : le tableau parle de moi (la séance du jour, d'office), la porte des autres (amis, puis rendez-vous). | Choix de Tom (façon B) : le petit calendrier se lisait comme la date du jour. |
| 2026-12-24 | **La porte dit qui est là** : noms et enseigne au repos, plus de bandeau ; la porte touchée ouvre « Avec les amis » ; les rendez-vous et la programmation ont chacun leur écran. | Voir sans rien toucher ; Tom : le bandeau du prochain rendez-vous était « assez moche », la programmation mérite son menu. |
| 2026-12-04 | Sur téléphone, **la barre « Ta sortie » va à droite** (au centre, elle couvrait le tapis) et **le menu du compte tient sur deux colonnes** dans le panneau de l’ordinateur. | Tapis intouchable et menu débordant sur iPhone et Pixel 9. |
| 2026-12-04 | **Un bouton revient à l’ancien menu** (« Ancien menu » / « Le garage », en haut de l’accueil). En ancien menu, la scène est détruite en entier et, au lancement suivant, rien du garage n’est téléchargé. Sans rechargement (les capteurs restent connectés) ; choix gardé sur l’appareil, sans suivre le compte. | Demande de Tom : pouvoir revenir en arrière, sans que le garage ralentisse. La lenteur dépend de la machine. |
| 2026-12-04 | **Toucher un objet y fait marcher le personnage** ; il reste devant tant que le panneau ou la fenêtre est ouvert, puis retourne au mur. | Demande de Tom : le personnage suit ce qu'on touche. |
| 2026-12-08 | **Du garage à la route** : « Rouler » mène le personnage à la porte et la sortie part à son premier coup de pédale, sous la lumière du dehors, sans écran de chargement. | Voir [la spec](../superpowers/specs/2026-12-08-garage-vers-sortie-design.md). |
| 2026-12-09 | **Plus de home trainer ni de tapis dans le garage** : porte levée sur la route, verrière, murs en parpaings, grande affiche à flèches, étagère à trophées, vélo sur un petit support et chaussures sur le paillasson. | Maquettes validées par Tom : « on ouvre la porte et on part ». |
| 2026-12-04 | **Démarche revue**, au garage comme en course : les pieds ne glissent plus (talon, pied à plat, avant-pied), la jambe d’appui est presque tendue en marchant, le bassin et les épaules tournent du bon côté ; il pivote avant de partir, prend son élan, ralentit à l’arrivée et piétine quand il se tourne. | Demande de Tom : déplacement « pas assez naturel ». |
| 2026-12-15 | **Le vestiaire se fait dans le garage** : la **penderie** remplace le placard ; la toucher fait aller le personnage devant elle, retourné face à la caméra qui vient l'y cadrer (le banc et les chaussures ont glissé vers le centre pour ne pas lui cacher les jambes ; 17/12), et ouvre le panneau « Ma tenue » à droite, **sans voile** (on regarde le personnage). Une pièce portée se voit aussitôt, avec un petit geste ; une pièce offerte s'**essaie** avant d'être prise ; Vélo / Course dans le panneau. **Le matériel** s'ouvre en touchant le vélo (trainer, ceinture) ou les chaussures (tapis, capteur de foulée, ceinture) : le personnage l'installe sur place. | Demande de Tom : le vestiaire était trop statique, hors du « monde » du garage. [Spec](../superpowers/specs/2026-12-15-vestiaire-garage-design.md) ; la vitrine des défis suit (PR 2). |
| 2026-12-15 | **La vitrine des défis remplace l’étagère à trophées** : au-dessus du tableau, de sa largeur, une place par défi ; la toucher fait monter la caméra vers elle et le personnage se range à sa droite ; « Défis » de la Progression y mène aussi. L'ancien écran des défis reste en ancien menu et sans scène. | Variante A (vitrine murale compacte) choisie par Tom sur rendus, contre une armoire sur pieds et une vitrine haute. |
| 2026-12-23 | **La fiche du coureur est au garage** : toucher le personnage fait venir la caméra à lui et ouvre « Ma fiche » à droite, sans voile (vélo : masse, FTP, puissance et cardio ; course : allure au seuil et cardio ; sans « Enregistrer »). Au repos, une étiquette à côté de sa tête résume (« Moi · 200 W · 2,50 W/kg », « Moi · 5:00 /km »). Les fenêtres « Mon coureur » et « Zones de course » restent en ancien menu et sans scène. | La fiche était à trois clics. Variante A (panneau à côté de lui) choisie par Tom sur maquettes. [Spec](../superpowers/specs/2026-12-23-fiche-au-garage-design.md). |
| 2026-12-13 | **Interrupteur « Vélo / Course » au-dessus de « Rouler »** (icônes seules et petit sur téléphone), caché au départ et en sortie ; **un appareil qui se connecte choisit son sport** (home trainer : vélo ; tapis ou capteur de foulée : course), sauf en sortie. Le dernier connecté l'emporte ; ensuite le choix du coureur reste. | Toucher le vélo ou les chaussures ne se devinait pas et demandait un appareil branché. |
| 2026-12-23 | **L'ordinateur montre « le trajet »** : la caméra s'approche de son écran élargi, au lieu d'ouvrir un panneau ([ordinateur.md](ordinateur.md)). | Tom ne trouvait pas les connexions intuitives. |
| 2026-12-23 | **L'affiche ouvre la carte des parcours**, un monde illustré plein cadre, à la place du panneau « Ton parcours » ; le personnage ne marche plus jusqu'à elle. | Demande de Tom : la carte et la liste en un seul écran. [Spec](../superpowers/specs/2026-12-23-carte-parcours-design.md). |
| 2026-12-23 | **Le coin bureau redessiné** : tréteaux, caisson à tiroirs, écran sur pied, clavier, tasse, tabouret, tapis, roue au mur. | Demande de Tom : « les améliorer ». |
| 2026-12-23 | **Plus de roue de secours au mur** au-dessus du bureau. | Demande de Tom : « retire ça ». |
| 2026-12-25 | **La barre « ta sortie »** remplace la ligne « Ta sortie » et l'interrupteur posé au-dessus : vélo ou course, trois cases (parcours, séance, home trainer ou tapis) et un grand bouton qui dit la **prochaine étape** (« Brancher », « Connexion… », « Rouler » ou « Courir », « Reprendre »). Sur téléphone, elle prend toute la largeur et couvre les chaussures. | Choix de Tom (piste B) : au premier regard, on ne savait pas quoi toucher. [Spec](../superpowers/specs/2026-12-25-garage-et-menu-design.md). |
| 2026-12-25 | **Un même mot partout** : « Home trainer », « Tapis », « Séance », « Parcours » dans la barre, sur les objets et en tête des panneaux ; « Connecté » et « Connexion… » dans les deux. Plus d'étiquette « À brancher » sur le vélo ni sur les chaussures : la barre le dit. | Demande de Tom : « assure-toi d'être cohérent ». |

## Plan du garage

Vu de face, de gauche à droite (la caméra regarde le mur du fond, un peu en plongée). Murs en parpaings, plinthe terre cuite, verrière à montants d'acier sur le ciel.

| Objet | Où | Ce qu'il montre | Toucher l'objet |
|---|---|---|---|
| **Penderie** « Tenue » | contre le mur de gauche | casque et bidon dessus | ouvre le **vestiaire** : il reste devant la penderie, face à la caméra qui vient à lui, panneau « Ma tenue » à droite (voir plus bas) |
| **Affiche** | mur du fond, à gauche | le parcours retenu, en grand | ouvre la **carte des parcours** ([parcours.md](parcours.md)) ; **‹ ›** passent au parcours précédent ou suivant sans rien ouvrir |
| **Vitrine des défis** | au-dessus du tableau, de sa largeur | une place par défi (deux rangées de 11) : coupe dorée (légendaire), argentée (rare), médaille (ordinaire) une fois réussi, énigme « ? » sous verre sinon ; le bandeau s'éclaire avec le nombre de réussis | s'ouvre dans le garage : la caméra monte vers elle, ses places se touchent, les flèches passent de l'une à l'autre, le panneau dit le défi choisi (spec [vestiaire-garage](../superpowers/specs/2026-12-15-vestiaire-garage-design.md)) |
| **Tableau blanc** | mur du fond, au milieu, sous la vitrine et grand | la séance du jour ou choisie, écrite au feutre, ou « Sortie libre » ; la prochaine prévue en bas | ouvre « Ta séance » |
| **Banc, chaussures** | au premier plan à gauche | les chaussures de course sur le paillasson (le modèle du coureur à pied, `shoes.glb`, aux couleurs de la tenue) ; pastille verte : tapis connecté | ouvre « Ton tapis » : tapis, capteur de foulée, ceinture ; « Ajouter » ou « Connecté » (sur téléphone, sous la barre : la case « Tapis » les remplace) |
| **Personnage** | adossé au montant de la porte | sa tenue, la ceinture cardio, le capteur de foulée ; une étiquette résume son sport | ouvre « Ma fiche » : la caméra vient à lui, panneau à droite |
| **Vélo** | devant la porte, sur un petit support | pastille verte : home trainer connecté | ouvre « Ton home trainer » : home trainer, ceinture ; « Ajouter » ou « Connecté » |
| **Porte du garage** | mur du fond, à droite, **levée au repos** | le départ du parcours choisi et, devant sur leur vélo, mes amis en ligne (trois au plus), nommés (« ▸ » : il roule ; point vert : en ligne) ; pendue au rideau, l'enseigne du prochain rendez-vous (jour, heure, séance, inscrits, ou « … t'invite », qui se refuse par « Non merci » dans « Rendez-vous » ; orange quand la salle est ouverte) ; rien ne se recouvre, « Moi » descend au besoin | ouvre « Avec les amis » : une tuile par ami (« Rejoindre » s'il roule, sinon « Inviter »), « Rendez-vous » (son écran : la liste et « + Programmer une séance à plusieurs ») et « Tous les coureurs » ; l'enseigne mène droit aux rendez-vous, et celle d'une salle ouverte y entre |
| **Bureau, ordinateur** | à droite, en avant de la porte, écran large | le trajet en miniature, sans texte ; une enveloppe s'il y a des nouveautés | la caméra s'approche : « Où vont tes données » ; l'enveloppe ouvre les nouveautés |

Derrière la porte, le départ du parcours choisi, en direct : le rideau reste baissé tant que le monde se prépare, et ne se referme que pour changer de parcours ou rejoindre un ami ([spec](../superpowers/specs/2026-12-09-porte-monde-vivant-design.md)). Au départ, il sort dans ce qu'on voyait déjà ; le vélo quitte son support, « Annuler » l'y repose. La barre du bas ne couvre ni le vélo ni le personnage.

Par-dessus la scène, seulement : la marque en haut à gauche et, en bas, **la barre « ta sortie »**. De gauche à droite : l'interrupteur vélo ou course ; la case **Parcours** (ouvre la carte), la case **Séance** (ouvre « Ta séance »), la case **Home trainer** ou **Tapis** (ouvre l'appareil du sport) ; puis le grand bouton. Une case prête porte une coche verte, une case à compléter est cernée d'orange. Rien de branché : le bouton dit « Brancher » et ouvre l'appareil. Un appareil connu mais éteint : « À allumer », et le bouton reste « Brancher ». Au départ, les cases et l'interrupteur s'effacent, « Annuler » reste. Fenêtre étroite (700 px au plus) : le bouton passe dessous. La barre se charge avec le garage, pas au lancement.

Les panneaux s'ouvrent **du côté opposé à l'objet** (penderie, vélo, chaussures et tableau : à droite), pour qu'on voie l'objet changer pendant qu'on choisit. L'ordinateur, lui, n'ouvre pas de panneau : la caméra s'approche de son écran. Sur iPhone, le panneau est bord à bord (pas de carte flottante, pas de coins arrondis), avec les marges de l'encoche.

## Les gestes du personnage

Chorégraphie, sans jamais bloquer l'écran (on peut toucher autre chose pendant qu'il bouge ; le geste en cours s'achève ou s'interrompt proprement) :

| Déclencheur | Ce qu'il fait | Durée |
|---|---|---|
| Rien | adossé au mur, bras et chevilles croisés ; toutes les 10 s environ, regarde à gauche, puis à droite | — |
| « Ajouter » un appareil | marche jusqu'au vélo ou aux chaussures et s'y penche le temps de la recherche ; trouvé, l'appareil apparaît (pastille verte, ceinture sur lui) ; sinon il revient | le temps de la recherche |
| Appareil connecté par ailleurs (reconnexion au lancement, écran du garage) | apparaît directement, sans le trajet | — |
| Toucher un objet | marche jusqu'à lui (le panneau s'ouvre sans l'attendre) et reste debout devant ; revient au mur à la fermeture. Vélo ou chaussures : il va devant et le matériel s'ouvre. Le toucher lui-même (sa fiche) ne le déplace pas | selon la distance |
| Choisir une séance | se tourne vers le tableau, efface, écrit ; le profil se trace de gauche à droite | ≈ 3 s |
| Choisir un parcours | l'affiche est remplacée (décollée, la nouvelle posée) | ≈ 1 s |
| Penderie (vestiaire) | va devant la penderie, s'y retourne face à la caméra (sans toucher aux portes) ; y **pose** (respire, change d'appui, coups d'œil) tant que le panneau est ouvert ; une pièce portée : un petit geste (maillot tiré, main au casque, lunettes ajustées, regard aux pieds, mains frottées) ; glisser sur lui le tourne ; retour au mur à la fermeture | ≈ 6 s pour venir |
| « Rouler » | décroche le vélo, le pousse jusqu’à la porte (à hauteur du guidon, penché, une main sur chaque cocotte), l’enjambe en penchant le vélo vers lui pour passer la jambe droite par-dessus la selle (1,1 s) ; monde prêt, il sort, s'arrête au départ du parcours et pose le pied ; l'écran Sortie attend le premier coup de pédale ([spec](../superpowers/specs/2026-12-09-depart-sur-la-route-design.md)) | ≈ 5 s, puis l'attente |

**Le vestiaire** ([spec](../superpowers/specs/2026-12-15-vestiaire-garage-design.md)). Panneau à droite, environ un tiers de l'écran (la moitié sur téléphone, bord à bord sur iPhone), sans voile ni défilement : en tête « Ma tenue », le niveau, Homme / Femme et Vélo / Course ; puis les emplacements avec leur nombre de pièces, les pièces par six (l'origine d'abord) et, quand un niveau attend, « n pièces à choisir ». Un emplacement du vélo (cadre, guidoline, selle, pneus) amène la caméra sur le vélo et il se tourne vers lui. Au choix d'un niveau, **toucher une offre l'essaie** sur lui sans rien enregistrer ; « Je la prends » la garde, « Plus tard » ou la fermeture remet la tenue d'avant. Un toucher bref sur la scène hors de lui, la croix ou Échap ferment ; le départ, l'accueil caché ou un autre écran aussi. Les flèches du clavier le tournent. Sans la scène (ancien menu, scène indisponible), l'ancien écran du vestiaire s'ouvre à la place ; « Vestiaire » de la Progression et « Ma tenue » des Défis mènent au garage quand il est là.

**Course à pied.** Le sport choisi dans le garage change aussi le personnage : en course, c'est le coureur à pied (casquette, chaussures de course, `runner.glb`, chargé à la première bascule) dans sa tenue de course ; le cycliste revient avec le vélo. La tenue : [defis.md](defis.md).

**Bluetooth.** Un navigateur n'ouvre sa recherche d'appareils que pendant le geste de l'utilisateur : la fenêtre de recherche s'ouvre **dès le toucher de « Ajouter »**, et le personnage va au vélo ou aux chaussures en même temps. Appareil trouvé : il apparaît. Recherche annulée ou échouée : il revient au mur, et le panneau dit pourquoi. Les règles de l'écran du garage ([accueil-appareils.md](accueil-appareils.md)) ne changent pas : il reste l'endroit des réglages fins (protocole, oubli, trainer simulé).

## Technique

- **Personnage** : `garage.glb`, le cycliste (`tools/assets/avatar.ts`, option `standing`) lié debout, avec la tenue du vestiaire. Poses calculées (`render/riders/garage-pose.ts`) : adossé (bras et chevilles croisés), penché sur le vélo ou les chaussures (installer un appareil), pose du vestiaire et gestes d'essai, écriture au tableau (cinématique inverse du bras vers la pointe du feutre) ; la marche vient de `run-pose.ts`. Le corps s'incline vers le mur autour des pieds ; les coups d'œil tournent le cou et la tête (`glanceAt`).
- **Chorégraphie** : `domain/garage/director.ts` (file de gestes, positions, durées, interruption), testé seul ; `app/garage-stage.ts` cadence les images et décide de ce qui est installé (un appareil cherché n'apparaît qu'une fois rapporté). La vue 3D (`render/garage/`) ne fait que jouer ce qu'ils disent ; les boutons des objets (`ui/home/garage-spots.ts`) suivent ses rectangles projetés.
- **Décor** : pièces simples (boîtes, cylindres) à facettes, palette du jeu, éclairage chaud d'une lampe ; vélo `bike.glb` ; support et coupes de la vitrine modélisés simplement, chaussures `shoes.glb`. Tableau et affiche : textures dessinées dans un canevas (le profil de la séance vient de `digestWorkout`, celui du parcours de `renderCourseSparkline`).
- **Poids et lancement** : le moteur 3D n'est **pas** dans le lancement (budget de 165 Kio) : `composition/garage.ts` charge à part `garage-kit.ts` (panneaux, metteur en scène), qui charge à son tour la scène (`garage-view`, avec three.js). Le garage ne rend une image que quand quelque chose bouge : **aucune au repos**, une minuterie le réveille pour le prochain coup d'œil ; rien quand l'accueil est caché.
- **Ce qui n'est pas dans la première image vient après** (5 décembre 2026) : le modèle des amis et les matières de tout ce qui est caché se préparent en tâche de fond (`GarageView.warm`). La pièce se dessine en une trentaine de maillages (`mergeStatic`) et le tableau se découvre sans être repeint. Mesures : [docs/performance.md](../performance.md).
- **Le garage d'abord** : au lancement, le portrait du coureur et la vue 3D de la sortie attendent que la première image du garage soit à l'écran (`garageGate`, 15 s au plus ; ouvrir la sortie n'attend pas). Les matières sont compilées d'avance (`compileAsync`), sans quoi la page se fige. Le garage ne charge rien du code du monde (`riders/jersey.ts` à part).
- **En sortie, le garage sort de la mémoire** (`app/garage-scene.ts`) : géométries, matières, textures, modèles (les siens, pas ceux de la sortie), canevas et moteur sont détruits ; au retour sur l'accueil, la scène se refait sur un canevas neuf (environ 1,4 s sur ordinateur).
- **Barre de chargement** (`app/garage-loading.ts`) : tant que la scène n'est pas à l'écran, une carte au centre suit les étapes réelles, racontées comme des gestes d'atelier (« Changement de pneu », « Graissage de la chaîne », « Réglage du dérailleur », « Serrage des freins », « On gonfle les pneus »). Elle ne recule pas et n'ajoute aucune attente ; au retour de la sortie, elle repart.
- **Appareil qui peine** : sur un GPU logiciel (SwiftShader, llvmpipe, adaptateur de secours WebGPU), ou après six images de plus de 0,2 s de suite, le garage passe en rendu léger (définition 1:1, sans ombres) et ne s'anime plus : comme en mouvements réduits, tout se fait d'un coup. Les runners de CI sont dans ce cas : les trajets y sont vérifiés par les tests unitaires, la marche se voit sur l'appareil.
- **Accessibilité** : chaque objet est un vrai bouton posé sur la scène (nom et rôle lus par un lecteur d'écran) ; mouvements réduits : pas de trajet, l'appareil apparaît, le tableau s'écrit d'un coup.
- **Repli** : sans WebGPU ni WebGL2, les objets deviennent une rangée de boutons au milieu de l'écran (`.home[data-garage='failed']`) : rien ne se perd.
- **Compte** : sur l'accueil, le compte (bouton Strava, menu des intégrations) est posé dans l'ordinateur et, connecté, caché : ses lignes sont la source du trajet (`ui/home/garage-journey-model.ts`) et toucher une carte clique la sienne. Ailleurs, il reste dans l'en-tête.

## Ce qui disparaît de l'accueil actuel

Les vignettes de parcours, la colonne des séances, la carte « Ta sortie » séparée, les pastilles Appareils, coureur et Strava de l'en-tête, la barre d'icônes de navigation de l'iPhone. Leurs fonctions passent par les objets (tableau ci-dessus). L'écran Séances (bibliothèque, éditeur) reste, ouvert depuis le panneau du tableau (« Toutes les séances », « + Créer »).

## Lots

1. **Garage 3D fixe** : pièce, objets, personnage au repos, objets touchables et panneaux ; appareils, affiche et tableau suivent l'état (sans animation). Remplace l'accueil sur les cinq appareils.
2. **Gestes** : chorégraphie, marche au placard et ajout par Bluetooth, écriture au tableau, changement d'affiche.
3. **Ordinateur** : connexions, enveloppe des nouveautés ; « Rouler » qui monte sur le vélo.

Chaque lot : scénario de bout en bout sur desktop, mac, pixel9, iphone13, ipad ; une entrée de nouveauté au lot 1 (puis modifiée).

## À vérifier sur l'appareil

- La marche, l'écriture au tableau, les coups d'œil : WebKit et Chromium de Playwright rendent sans vrai GPU, le garage y est immobile.
- La recherche Bluetooth qui s'ouvre pendant que le personnage va au vélo ou aux chaussures (Chrome Android, Bluefy).
- Le vestiaire : glisser du doigt pour tourner le personnage, la respiration et les gestes d'essai, le panneau sur iPhone (moitié droite, encoche).
