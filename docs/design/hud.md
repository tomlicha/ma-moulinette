# HUD de la sortie

Référence permanente du HUD affiché par-dessus la vue 3D (écran **Sortie**, voir [sortie.md](sortie.md) pour l'écran lui-même). Toute évolution du HUD part de ce fichier et le met à jour.

- Code : [`src/ui/ride/hud.ts`](../../src/ui/ride/hud.ts) (affichage), [`src/ui/ride/hud.css`](../../src/ui/ride/hud.css) (style), [`src/ui/ride/hud-model.ts`](../../src/ui/ride/hud-model.ts) (calculs purs, testés).
- Branchement : [`src/composition/hud.ts`](../../src/composition/hud.ts) construit `HudPresenter` ([`hud-presenter.ts`](../../src/ui/ride/hud-presenter.ts)), qui rafraîchit toutes les 125 ms tant que l'écran Sortie est affiché.
- Planches de travail (claude.ai) : [trois propositions](https://claude.ai/artifact/749sgeL3BqXciEr1dpn4q2), [lisibilité](https://claude.ai/artifact/BwzRiDrk5v9ZZM63hjqmaK), [paliers à venir](https://claude.ai/artifact/7NTViEqa8FnhgmXXgDvoif). Direction graphique d'origine : [Direction graphique](https://claude.ai/artifact/XsuzQxwA5WEKoyn8Jxu4nP), planches Main, Erg et Style.

## Décisions

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-11-11 | Proposition **A · Panneaux** retenue, face à « Compteur » (un bloc dans un coin) et « Flottant » (chiffres sans panneau). | Reprend la maquette validée ; chaque information a une place fixe, la même en sortie libre et en séance. |
| 2026-11-11 | Puissance regroupée avec FC, cadence et vitesse dans un seul bloc en haut au centre ; puissance dominante ; altitude retirée. | Un seul endroit à regarder, juste au-dessus du cycliste. L'altitude n'aide pas à rouler ; le dénivelé cumulé et la pente suffisent. |
| 2026-11-11 | Widgets réduits à 90 % (`--hud-k`). | Moins de scène masquée, lisibilité intacte. |
| 2026-11-11 | Cartes de mesures sous la vue retirées ; HUD complet affiché dès l'écran Sortie ; téléphone en paysage uniquement. | Le HUD est l'affichage unique ; pas de saut de mise en page au départ de la sortie. |
| 2026-11-12 | La sortie passe **plein écran** : le HUD couvre la fenêtre, sa scène 1280 × 720 est ajustée et centrée ; le message de la séance s'y affiche. | Voir [sortie.md](sortie.md). |
| 2026-11-11 | **Verre dépoli** retenu pour la lisibilité, face à « Bandeau opaque » et « Clair adaptatif ». | Le gris translucide laissait passer le ciel clair : libellés gris clair autour de 2,5:1 devant les nuages (calcul à la main, à remesurer dans la planche « Lisibilité »). Le flou supprime les contours nets sous le texte ; la teinte plus dense et les libellés éclaircis remontent le contraste, sans changer l'esprit de la maquette. |
| 2026-11-13 | Panneaux **calés sur les bords de la fenêtre** : celui de gauche dans le coin, à 24 px, au lieu de x 64 dans la scène centrée. | Sur une fenêtre plus large que 16:9, le panneau gauche flottait loin du bord et masquait le paysage ; dans le coin, la route est dégagée. |
| 2026-11-13 | **Version téléphone** (paysage) : échelle plancher de 0,75, panneaux à 100 %, bloc central étroit sur deux rangées, liste « À suivre » à 3 ou 2 éléments, bandeau du bas sur toute la largeur. Face à un bloc central large (zone et écart en colonne à droite des mesures) et à un bloc centré avec la ligne de zone dessous. | Des utilisateurs trouvaient l'application illisible sur mobile : la scène 1280 × 720 ajustée à la hauteur tombait à 0,54 sur un iPhone 13 couché, soit des libellés de 7,8 px et un en-tête « À suivre » de 6 px. Le bloc étroit garde toutes les données en laissant la route visible de part et d'autre. |
| 2026-11-13 | Liste **« À suivre »** sous la tuile du palier, proposition **A′ · Pile compacte**, face à « Barres d'intensité » et « Fil du temps ». Une ligne par palier : les watts et la durée, sans le type. Une série d'intervalles tient dans un cadre, avec ses deux paliers et le numéro de répétition. | Lisible d'un regard en plein effort, sans second panneau. Le type de palier n'apporte rien : la couleur et les watts suffisent. Avec des 30/30, quatre lignes identiques ne disaient rien de plus ; le cadre montre la série et où on en est. |
| 2026-11-13 | **Zones plus vives** dans tout le HUD (tuile, liste, barre de zones, profil de séance), Z1 en gris clair ; texte foncé sur toutes les pastilles, Z6 compris. | Les teintes de la planche de style paraissaient ternes sur le verre sombre, surtout en série d'intervalles. Le gris de Z1 reste gris, comme le veut l'usage, mais clair. |
| 2026-11-18 | **Verre clair « Doux »** : panneaux crème translucides, texte foncé, accent orange brûlé (ERG / SIM, partie parcourue, message de séance cerclé d'orange sur fond pêche). Mise en page inchangée. Panneaux translucides (55 %, 60 % sans flou), sans halo. **Mode sombre** selon le réglage de l'appareil (`prefers-color-scheme: dark`) : verre sombre `rgba(24, 30, 40, .70)` (`.78` sans flou), texte blanc, libellés `#E4EAF2`, accent et message menthe `#5BE3C9`, zones vives en couleur de texte, mini-carte bleu nuit (`MAP_DARK`) ; libellés à au moins 5,1:1 devant le ciel le plus clair. Les commandes posées sur la vue (menu, vitesses, boutons de séance, encart des coureurs, mini-carte, chargement) suivent. Face aux palettes Alpage, Piste, Roubaix et Riviera ([planche](https://claude.ai/artifact/E4x617Uqdcp9GHZ3arTTzh), rangée « Thème clair »). | Un seul thème clair dans toute l'application, plus agréable pour la plupart des gens que le verre sombre ; l'orange était déjà l'accent des menus. Les zones gardent leurs teintes vives (Z1 un peu plus soutenu) ; la cible en couleur de zone prend une version assombrie (`--hzt1` … `--hzt6`), sinon l'orange ou le jaune tombent sous 3:1 sur le verre clair. |
| 2026-11-18 | Le profil du bas montre la **route entière** sous le cycliste (de carrefour à carrefour), avec un point qui avance dessus, au lieu d'une fenêtre de 3 km qui défile. | Le col se lit d'un coup d'œil et l'avancement se voit sur la courbe ; le profil ne bouge plus entre deux carrefours. |
| 2026-11-18 | **Dans l'ascenseur céleste** (Route arc-en-ciel), le bandeau du bas change de sens : « Altitude » et l'altitude du monde (« 263 m ») à la place de la pente, le trajet de l'ascenseur (« Ascenseur céleste · 100 → 480 m ») à la place du nom du parcours, une barre de progression de la montée à la place du profil, et « Gare céleste dans 22 s » à la place du prochain sommet. Tout revient à l'arrivée. Sortie libre seulement : en séance, le bas reste le profil de la séance. | La pente est nulle dans la cabine, et l'ascenseur est une route de 20 m : son profil aurait été un trait plat. Ce qu'on veut savoir dans la cabine, c'est la hauteur gagnée et le temps qui reste. Le dénivelé du panneau de gauche ne compte pas la montée en ascenseur (voir [route-arc-en-ciel.md](route-arc-en-ciel.md)). |
| 2026-12-23 | **Barre de niveau** en tête du bloc central, à jour toutes les 5 s, et **fête** à chaque niveau passé en route ([conception](../superpowers/specs/2026-12-23-barre-de-niveau-design.md)). Les panneaux sous le bloc central (message, bandeau de défi, carrefour) descendent d'autant (`--hud-lv`). | Voir son niveau avancer en roulant, et fêter le passage sur le moment plutôt qu'à l'arrivée. Le choix de la pièce reste à l'arrivée : rien à toucher en plein effort. |
| 2026-12-27 | Bloc central **« Rangée alignée »** : la cible à côté de la puissance, zone et ERG à droite, une ligne de détails, puis **les mêmes quatre colonnes** en sortie libre et en séance (FC, cadence, vitesse, G / D), sans unités. Face à « L'essentiel » (moyenne, écart, plage et % de la FTP retirés). | Avec l'équilibre G / D, douze informations tenaient sans grille commune : la carte paraissait brouillonne. |

## Repère et mise en page

Le HUD est mis en page dans une scène fixe de **1280 × 720 px**, puis ajustée à la fenêtre : `--hud-s` = le plus petit de largeur / 1280 et hauteur / 720, et la scène est centrée (`--hud-x`, `--hud-y`). Le HUD couvre toute la fenêtre hors zones sûres ; sur un écran plus large ou plus haut que 16:9, les panneaux restent à leur taille mais se calent sur les bords de la fenêtre, à 24 px de scène (`--hud-m`) : celui de gauche dans le coin haut gauche, le centre et le message en haut, le bandeau en bas. Les marges entre la scène centrée et la fenêtre leur sont données par `--hud-ox` et `--hud-oy`. Les panneaux sont ensuite réduits à 90 % (`--hud-k`) autour de leur point d'ancrage, qui les garde collés à leur bord.

| Panneau | Position (scène 1280 × 720) | Ancrage du 90 % | Contenu |
|---|---|---|---|
| Gauche | coin haut gauche de la fenêtre, à 24 px ; l 250 | haut gauche | Sortie libre : nom du parcours, temps, distance, dénivelé positif. Séance : palier (type, n° / total, ou « rép. 3 / 10 » dans une série), compte à rebours, barre de progression, temps fait / durée, cadence visée, puis la liste « À suivre » (voir plus bas). |
| Centre | x 370, à 24 px du haut de la fenêtre ; l 540 | haut centre | À vélo, la **barre de niveau** en tête (« Niv. 4 », la part faite, « Niv. 5 », les points qui manquent ; absente en course à pied). Puis la puissance 3 s (76 px), en séance la cible à côté (« → 140 », à la couleur de sa zone, 44 px), et à droite la pastille de zone (en séance avec ERG ou PLAGE). Une ligne de détails : « Puissance 3 s » et % de la FTP, ou en séance « moy. 243 W », écart et plage. Sous un filet, les colonnes à 38 px, sans unités : FC (avec sa zone, « FC · Z3 »), cadence, vitesse, et G / D avec un capteur de puissance. Barre de zones. |
| Bas | x 64, à 24 px du bas de la fenêtre ; l 1152, h 90 | bas centre | Sortie libre : pente, profil de la route entière sous le cycliste, de carrefour à carrefour (le col au complet : le profil reste en place et un point avance dessus ; il change à chaque carrefour franchi), avec le prochain sommet en pointillé s'il est sur cette route, mode SIM ou ERG, état du trainer et de la ceinture. Séance : nom, temps fait / total, palier suivant, profil de la séance avec curseur, paliers passés atténués. |
| Segment | à droite, en tête de l'encart des coureurs et de la carte (`#near`, sortie.css) ; sur téléphone, à la place de la carte | — | L'annonce, le chrono, la place en direct au classement et le temps d'un [segment](segments.md) ; absent le reste du temps. Au carrefour, la carte reprend la place. Le milieu reste à la route. |
| Message | x 340, sous le panneau central ; l 600 | haut centre | Message de la séance en cours (consigne du fichier), sous le panneau central ; absent sans message. |
| Défi réussi | x 370, y 231 sous le panneau central (sous le message s'il y en a un) ; l 540 | haut centre | Pastille dorée, médaille, « Défi découvert », nom et points, 6 s ([defis.md](defis.md)). Sans rien à toucher ; le carrefour descend d'autant. |
| Fête de niveau | x 370, au-dessus du bandeau du bas ; l 540 | bas centre | Quand un niveau passe en route : la barre se remplit (0,6 s), puis 6 s de feu d'artifice et de confettis sur toute la vue et une carte dorée « Niveau n ! » avec les trois pièces de ce niveau, « À choisir à l'arrivée ». Sans rien à toucher. Elle attend qu'on puisse la voir (écran de la sortie devant soi, vue 3D prête, carrefour passé, bandeau de défi parti) ; si un carrefour ou un défi arrive pendant qu'elle joue, elle se retire et revient entière. Sur téléphone, sous le message d'une séance, la carte se passe des dessins. Deux niveaux passent l'un après l'autre ; l'arrêt de la sortie l'emporte. Animations réduites : la carte seule. Qualité réduite : 4 gerbes et 60 confettis, au lieu de 6 et 140. |
| Haut droit | libre | | Bouton du menu de la sortie ; réservé en dessous à la liste du groupe (multijoueur). Le compteur de rendu (`view-stats`), masqué par défaut, s'y affiche si on le demande dans le menu. |

États :

- **Sortie libre**, y compris avant le départ : les trois panneaux, version sortie. Avant le départ, le parcours et la pente sont en « – », le profil montre la première route en entier ; le HUD ne change donc pas de forme au démarrage.
- **Séance** : les trois panneaux, version séance ; le bloc central garde la même forme qu'en sortie libre, la cible en plus. « moy. 243 W » est la puissance moyenne depuis le début de la séance, pauses exclues et roue libre comprise. En course à pied, l'allure est déjà en grand : pas de colonne « Vitesse » en séance, ni de moyenne.

**Portes de séance** (dans la scène 3D, pas dans le HUD) : une arche enjambe la route à chaque changement de palier à venir, de la couleur de la zone du palier qui commence (`--hz1` … `--hz6`, blanc devant un palier libre), **dès qu'elle est à portée de vue** (600 m), sans délai : plusieurs peuvent se voir à la fois. La fin du dernier palier a sa **porte d'arrivée**, une guirlande de Noël dense et lumineuse (toute l'année pour le moment), qui reste allumée pendant qu'on passe dessous ; le récapitulatif attend 4 s. La séance avançant au temps, chaque porte est posée là où le cycliste sera à sa vitesse du moment (au moins 2 m/s) et se recale en douceur, d'autant plus mollement qu'elle est loin. Rien en pause. Logique dans `domain/workout/gate.ts`, rendu dans `render/world/interval-gate.ts` et `finish-garland.ts`.

**Liste « À suivre »** (séance, panneau gauche, sous un filet) :

- En-tête : « À suivre », à droite le nombre de paliers après la liste et le temps jusqu'à la fin (« + 31 · fin dans 47:12 ») ; « Dernier palier » quand il n'y a plus rien.
- Au plus **4 éléments**. Une ligne par palier (30 px) : un bloc plein de la couleur de zone avec les watts en texte foncé, dont la longueur suit la consigne (66 px à 0, toute la largeur à 150 % de la FTP), puis la durée (« 30 s » sous la minute). Un dégradé de la zone part du bloc et s'efface vers la droite. Rampe : bloc en dégradé d'une zone à l'autre, « 156→117 ». Palier libre : bloc vide cerclé de blanc, « libre ».
- Le premier élément, ce qui arrive, est plus haut (38 px), plus grand, cerclé de sa zone avec un léger halo. Les troisième et quatrième s'estompent un peu (92 %, 82 %).
- **Série d'intervalles** : deux paliers A et B différents qui alternent (A, B, A…), A au moins deux fois ; un palier qui rompt l'alternance clôt la série. Elle compte pour un élément : un cadre clair avec A et B une seule fois, et à droite « rép. 4/10 », la répétition en cours ou sur le point de commencer. En tête de liste, celui des deux qui arrive est cerclé. Le dernier palier d'une série, s'il reste seul, s'affiche comme une ligne normale.
- Les watts suivent l'intensité réglée en cours de séance. La liste est reconstruite à chaque changement de palier et glisse vers le haut (0,45 s, sans animation si l'utilisateur réduit les mouvements).

Le HUD est le seul affichage des mesures : il n'y a plus de cartes sous la vue (retirées le 2026-11-11). Sous la vue ne restent que les commandes (sortie, séance, pilotage manuel, enregistrement).
Le HUD est le seul affichage des mesures : il n'y a plus de cartes sous la vue (retirées le 2026-11-11), et depuis le 2026-11-12 plus rien sous la vue du tout : les commandes (sortie, séance, pilotage manuel, enregistrement) sont dans le menu contextuel de la sortie ([sortie.md](sortie.md)).

## Téléphone

L'application est en **paysage uniquement** : pas de version portrait du HUD. Sur un téléphone couché (`(pointer: coarse) and (orientation: landscape) and (max-height: 600px)`, la même condition que les autres écrans), `hud.ts` pose la classe `compact` sur le HUD et la scène ne descend pas sous l'échelle **0,75** : elle déborde alors de la fenêtre, et les panneaux, calés sur les bords, sont à 100 % (`--hud-k: 1`, `--hud-m: 8px`). **Rien sous 16 px de scène**, soit 12 px réels.

| Panneau | Version téléphone |
|---|---|
| Gauche | l 256. Sortie libre : le même encart que sur ordinateur (nom du parcours, « Sortie libre », temps, distance, dénivelé), dans le coin, **presque contre le bord gauche de l'écran** (marge de 4 px de scène, soit 3 px réels, coins arrondis conservés ; côté encoche, la zone sûre garde la distance) ; seul l'écran court (≤ 360 px de haut) retire le nom et « Sortie libre ». En séance, la ligne « fait / durée » et le décompte « + 31 · fin dans » disparaissent ; la cadence visée reste. Liste « À suivre » à **3 éléments** si la vue fait au moins 380 px de haut, **2** en dessous (un iPhone dont Safari garde ses barres). |
| Centre | l 268 (340 en séance à vélo ou avec G / D), centré. Comme sur ordinateur, en plus petit : puissance 58 px, cible 34 px, zone réduite à son numéro (« Z4 »), puis la ligne de détails et les colonnes à 30 px, et la barre de zones. Sur un écran court (≤ 360 px de haut), la ligne de détails disparaît : la barre de zones montre la zone et la plage. |
| Bas | Large comme la fenêtre, à 20 px du bas. Sortie libre : sans les voyants des capteurs (un capteur muet affiche déjà « – »). Séance : le profil seul ; temps fait / total et « fin dans » en étiquette au-dessus, à gauche ; le nom de la séance disparaît. |
| Message | l 400, centré, sous le bloc central. |
| Défi réussi | l 400, à la place du message (sous lui s'il y en a un) ; reste doré dans les deux thèmes. |
| Carrefour | Un bandeau d'une ligne par route, à droite du panneau de gauche et **jusqu'à 6 px avant l'encart des coureurs** (`--near-clear`, 407 px environ), sous le bloc central. Chaque route : flèche, nom, longueur et pente ; la montée est sur la carte de l'encart. Le nom passe à la ligne plutôt que d'être coupé ; à quatre routes, deux par ligne, à cinq, trois (sur ordinateur et iPad : panneau élargi à 860, flèche au-dessus du nom). |

**Bords** : la zone sûre (encoche, barre de gestes) n'est gardée que du côté de l'encoche, déduit de l'orientation de l'écran (90° : à gauche, 270° : à droite, `html[data-notch]` posé par `hud.ts`). De l'autre côté, les panneaux vont à `--hud-m` du bord de l'écran ; en bas, la zone sûre de la barre de gestes reste. Les boutons de la sortie et l'encart des coureurs et de la carte, eux, sont à 6 px du haut et de la droite sur téléphone en paysage, sans zone sûre : l'écran est toujours rendu sans bordure ([sortie.md](sortie.md)). Le bloc central et le message restent centrés sur l'écran, donc au-dessus du cycliste (`--hud-cx` compense la boîte du HUD devenue asymétrique).

Les commandes de la séance (pause, palier suivant, ± 5 %) sont posées sur la vue, sous le bouton du menu : voir [sortie.md](sortie.md).

Mesuré en émulation (iPhone 13 844 × 390, le même avec les barres de Safari 844 × 340, Pixel 9 915 × 412) : libellés 12 px, puissance 43,5 px, compte à rebours 48 px, mesures 22,5 px, watts de la liste 15 à 18 px. À 340 px de haut, le bloc central s'arrête à une quinzaine de pixels du casque ; un message de séance, lui, le recouvre le temps de son affichage.

Une mesure absente ou muette depuis plus de 3 s s'affiche « – », jamais la dernière valeur connue.

## Style

Couleurs fixes, indépendantes du thème clair ou sombre de la page : le HUD est toujours posé sur la scène. Verre clair « Doux » depuis le 2026-11-18 (avant : verre sombre `rgba(24, 30, 40, .70)`, texte blanc, accent menthe `#5BE3C9`).

| Jeton | Valeur | Usage |
|---|---|---|
| `--hud-panel` | `rgba(255, 251, 246, .55)` | fond des panneaux, sous le flou : translucide, le décor se devine derrière |
| `--hud-halo` | `none` | halo autour des textes, essayé puis retiré : il faisait « briller » le noir sur le blanc |
| `--hud-blur` | `blur(16px) saturate(1.3)` | `backdrop-filter` des panneaux |
| `--hud-panel-flat` | `rgba(255, 251, 246, .6)` | repli sans flou (qualité réduite, navigateur sans `backdrop-filter`) |
| `--hud-edge` | `rgba(255, 255, 255, .55)` | liseré clair 1 px, qui dessine le verre |
| `--hud-shadow` | `0 6px 20px rgba(80, 50, 20, .1)` | détache le panneau du ciel |
| `--hud-fg` | `#14171A` | chiffres et titres |
| `--hud-muted` | `#2A303A` | libellés et unités, plus foncé que dans les menus : le panneau translucide n'est pas garanti clair |
| `--hud-accent` | `#C2410C` | pastilles ERG / SIM (texte blanc, 5,2:1), partie parcourue du profil, capteur connecté, bordure du message |
| `--hud-msg-bg`, `--hud-msg-fg`, `--hud-msg-edge` | `#FBE3D6`, `#14171A`, `#C2410C` | message de séance : fond pêche, texte foncé, bordure orange (sombre : menthe, encre, sans bordure) |
| `--hud-relief` | `#C3CBD5` | profil du parcours à venir, souligné de `--hud-relief-line` `#66758B` |
| `--hz1` … `--hz6` | `#B8C2CE` `#2E9BFF` `#1FE07F` `#FFD60A` `#FF7A1A` `#FF2D55` | zones de puissance, version vive (celles de la planche de style étaient `#8C99A8` `#3B82D6` `#2FA36B` `#F2C230` `#F08A3C` `#B8322C`) ; texte foncé `#0B1422` sur les pastilles et les blocs, Z6 compris |

Cible en couleur de zone : `--hzt1` … `--hzt6` = `#5B6675` `#1A6FD8` `#0F8048` `#8A6A00` `#C2410C` `#D61F45`, au moins 4,7:1 sur le panneau.

Panneaux : rayon 14 px. Chiffres : sans ombre ni halo.

Opacité choisie au calcul (2026-11-18, teintes des mondes, pire cas la nuit) : à 55 %, les libellés `#2A303A` gardent 4,9:1 et les chiffres 6,6:1 ; à 60 % (sans flou), 5,6:1 et 7,5:1. Un essai à 38 % tenu par un halo crème autour des lettres a été écarté : le texte paraissait briller.

Typographie (polices servies par l'application via `@fontsource`, jamais depuis Google Fonts) :

- **Barlow Condensed** 600 et 700 pour les chiffres, `tabular-nums` ;
- **Barlow** 500 à 700 pour les libellés ;
- tailles dans la scène 1280 × 720 : puissance 76, compte à rebours 64, mesures 38, pente 40, valeurs du panneau gauche 26, libellés 16. Le minimum de la planche de style est 16 px en 720p.

## Lisibilité

- Libellés (16 px) : contraste d'au moins **4,5:1** avec le fond du panneau composé sur le décor. Grands chiffres : au moins **3:1**.
- Mesurer sur les trois mondes (jour, couchant, nuit) avec la planche « Lisibilité », qui calcule le pire pixel derrière chaque panneau.
- Si un monde très clair passe sous le seuil, la variante « Clair adaptatif » (panneau clair et texte foncé quand le décor est lumineux) est la suite prévue, pas une teinte plus opaque partout.

## Données

| Affiché | Source |
|---|---|
| Puissance 3 s (1 s sur un palier de séance ≤ 90 s) | `PowerAverage` sur les mesures du hub |
| FC, cadence | dernières mesures du hub, muettes après 3 s |
| Vitesse | vitesse virtuelle pendant la sortie, sinon celle mesurée par le trainer |
| Temps, distance, pente | `RideSnapshot` de la sortie virtuelle |
| Dénivelé positif | `ClimbCounter`, cumul des altitudes de la sortie |
| Prochain sommet, profil à venir | altitude du trajet (`nextSummitM`, `profileWindow`, `Journey.roadAt` pour les bornes de la route) : le trajet par défaut au-delà du prochain carrefour |
| Bandeau de l'ascenseur | `Journey.liftAt` (avancement, altitudes, nom de l'arrivée), textes par `liftBanner` de `ui/ride/hud-model.ts` (testé) |
| Carrefour annoncé | `Journey.pendingJunction` ; panneau « Carrefour » sous le panneau central ([parcours.md](parcours.md)) |
| Zone | `zoneOf` de `domain/workout/profile.ts`, FTP de la séance ou saisie |
| Cible, écart, palier, profil de séance | `WorkoutState` du déroulement de séance, `profileShapes` |
| Liste « À suivre », n° de répétition | `upcoming`, `findSeries` et `repetitionAt` de `ui/ride/hud-model.ts` (testés), intensité de la séance |

## À faire

- Mesurer le coût du flou au-dessus du canevas WebGPU sur un Android d'entrée de gamme ; sinon basculer en `flat` (fait par défaut sur écran tactile depuis le 16 novembre 2026 : qualité réduite, `src/render/core/quality.ts`).
- Vérifier le contraste sur des captures du vrai rendu, pas seulement sur les maquettes.
- Téléphone : vérifier la version compacte sur de vrais appareils (elle n'a été mesurée qu'en émulation), et la place du message de séance sur les écrans de moins de 360 px de haut.
