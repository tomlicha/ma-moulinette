# Écrans Appareils et Accueil

Référence permanente des deux écrans d'entrée de l'application. Toute évolution part de ce fichier et le met à jour.

- Code : [`src/ui/devices/devices-view.ts`](../../src/ui/devices/devices-view.ts) et [`garage-model.ts`](../../src/ui/devices/garage-model.ts) (écran Appareils, textes testés), [`garage.css`](../../src/ui/devices/garage.css) (son style), [`src/ui/ride/radar-model.ts`](../../src/ui/ride/radar-model.ts) (état des pastilles Trainer et Cardio de l'accueil, testé), [`src/ui/devices/rider-profile.ts`](../../src/ui/devices/rider-profile.ts) (fiche du coureur), [`src/domain/workout/zones.ts`](../../src/domain/workout/zones.ts) (`zoneRangesW`, zones en watts, testées), [`src/ui/home/home.css`](../../src/ui/home/home.css) (style), balisage dans [`index.html`](../../index.html), branchement dans `src/composition/`.
- Maquettes (claude.ai) : [Direction graphique](https://claude.ai/artifact/XsuzQxwA5WEKoyn8Jxu4nP), propositions A, B, C puis B1, B2, B3 sous la planche de style. Retenue : **B1 · Médaillon**.
- Refonte visuelle du 12 novembre 2026 : [trois directions de l'accueil](https://claude.ai/artifact/WGUyMUZaSszLNa58c1kqzb) (A · Verre givré, **B · Doux et chaleureux**, C · Cockpit sportif). Retenue : **B**, appliquée à tous les écrans (voir « Style »). Ce canevas est privé : seul son propriétaire l'ouvre.
- Refonte de l'écran Appareils du 12 novembre 2026 : [trois propositions](https://claude.ai/artifact/FH2tcDEQvkHgZJU9ZrGij7) (A · Tableau, B · Radar vivant, C · Grille d'accueil). Retenue : **C avec l'idée de B**. Canevas privé. Remplacée le 25 novembre.
- Refonte de l'écran Appareils du 25 novembre 2026 : [Nouvel écran Appareils](https://claude.ai/artifact/Lze5afpVsxNmaFjsptAFyc) (D1 à D6, itérations D5.1 à D6.3, puis D6.3 sur ordinateur et iPhone). Retenue : **D6.3 · Affiches** (voir « Appareils »). Canevas privé.

## Décisions

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-11-11 | Proposition **B · Vestiaire** retenue, avec le radar de la proposition C intégré ; variante **B1 · Médaillon** (le coureur au centre du radar) face à B2 (ondes au sol sous le vélo) et B3 (constellation, radar dans l'en-tête). | B1 est la plus lisible et la plus simple à réaliser, sur grand écran comme sur téléphone. |
| 2026-11-11 | Chaque bulle du radar donne le **rôle** (Trainer, Cardio), puis en plus petit le **nom réel** de l'appareil, puis l'état. Même chose sur l'accueil (radar réduit, sans la ligne d'état). | On reconnaît l'appareil sans lire les cartes. Le nom est celui de l'appareil connecté, sinon celui mémorisé au dernier usage. |
| 2026-11-11 | Parcours : **Appareils → Accueil → Sortie**. L'application s'ouvre toujours sur Appareils (un rechargement perd les connexions Bluetooth) ; quand les appareils connus sont reconnectés, elle passe seule à l'accueil. | Les appareils sont un préalable ; l'accueil est l'endroit où l'on choisit de rouler. |
| 2026-11-12 | Thème **« Doux »** (direction B de la refonte) retenu pour **tous les écrans** : fond crème, cartes blanches très arrondies, accent orange brûlé, **navigation en pastille flottante en bas**. Les trois fonds d'écran (scènes SVG) sont conservés. | Plus accueillant et plus lisible que le verre sombre ; l'orange était déjà l'accent des écrans Appareils et Sortie, ce qui règle le point « accent » resté ouvert. Contre A (évolution douce du verre) et C (cockpit sombre, rail à gauche). |
| 2026-11-12 | Le radar de l'accueil devient une **tuile carrée** (`mini`, 200 × 200), au lieu de 380 × 270 rognée par une hauteur maximale. | À 380 × 270 réduit, l'étiquette « Trainer » recouvrait le médaillon, et en téléphone paysage le médaillon était coupé. La tuile carrée met les étiquettes dans les coins, jamais sur le médaillon. |
| 2026-11-12 | Écran **Appareils** refait sur la grille de l'accueil (proposition **C**), avec l'idée de **B** : toucher le médaillon du radar ouvre la fiche du coureur. Trainer et capteur cardiaque sont réunis dans **une seule carte « Capteurs »**. Le profil du cycliste (masse, FTP, zones) rejoint l'écran. | Même carte titre, même tuile radar, même bouton que l'accueil : transition naturelle, tout visible sans défiler. Une carte « Capteurs » unique évite deux cartes quasi identiques ; la fiche du coureur n'occupe de la place que sur demande. |
| 2026-11-12 | Masse et FTP se choisissent sur une **roulette de chiffres en surimpression**, pas au clavier ; la FTP en trois roulettes (centaines, dizaines, unités), de 1 W en 1. | Le clavier du téléphone masque la moitié de l'écran, surtout en paysage ; une roulette se manie au pouce. |
| 2026-11-12 | **Radar clair** : la tuile sombre (bleu nuit, menthe) devient une tuile crème aux bulles blanches, sur l'écran Appareils comme sur l'accueil ; la « ceinture » devient un **capteur cardiaque** dans les textes. | Cohérence avec le thème « Doux » : la tuile sombre était le seul élément noir des deux écrans. « Capteur » couvre une ceinture, une montre ou un bracelet. |
| 2026-11-12 | **Invite plein écran** (téléphone en portrait) refaite en carte de verre translucide, avec bouton et astuce iPhone. | L'ancien écran opaque avec un « ⟳ » et un bouton brut était peu accueillant ; voir « Invite plein écran ». |
| 2026-11-25 | Écran **Appareils** refait : **« Ton garage »**, une **affiche illustrée par appareil** (D6.3), face à un tableau calqué sur l'accueil (D1), un atelier dessiné (D4), des branchements (D5 et ses itérations) et des cartes, billets ou affiches (D6). | Plus lisible et plus original que la grille ; l'état de chaque appareil se voit à l'aspect de l'affiche, et seul le bouton utile reste sous elle. |
| 2026-11-25 | L'écran ne sert qu'à **configurer le matériel** : sa **seule sortie est « Accueil »** (plus de « Continuer vers l'accueil », ni de fiche du coureur, ni de radar). **Aucune mesure en direct** (puissance, cadence, vitesse, bpm). **Trainer simulé : en développement seulement.** | Décisions de Tom : les mesures sont une information superflue ici ; le coureur se règle depuis l'accueil. |
| 2026-11-18 | **Fond adouci sur téléphone** (Accueil, Appareils, Séances, paysage tactile de 600 px de haut ou moins) : la scène est floutée (12 px) sous un voile crème plus dense (`rgb(244 237 227 / .55)`). Ordinateur et iPad gardent la scène nette. Face à un fond crème uni et à une mise en page qui laisse une fenêtre sur le décor. | Sur téléphone, les cartes couvrent presque tout l'écran : il ne restait du décor que des morceaux (nuage coupé, arbres tranchés par la navigation, immeubles entre deux cartes) qui brouillaient la lecture. Flouté, il garde l'ambiance de chaque monde sans formes parasites. |

## Radar

Retiré le 25 novembre 2026 avec la refonte de l'écran Appareils (`src/ui/ride/radar.ts` supprimé). L'accueil garde ses pastilles Trainer et Cardio, dont l'état vient de [`radar-model.ts`](../../src/ui/ride/radar-model.ts) (vert : connecté, rose : recherche, gris : non connecté, rouge : erreur).

## Appareils

Refonte du 25 novembre 2026, proposition **D6.3 · Affiches**. Écran de **configuration du matériel** : sa seule sortie est la pastille **« Accueil »** de l'en-tête. Aucune mesure en direct.

| Ordinateur · premier lancement | Ordinateur · trainer branché | Ordinateur · appareils connus, éteints |
|---|---|---|
| ![](captures/appareils/desktop-vide.png) | ![](captures/appareils/desktop-branche.png) | ![](captures/appareils/desktop-connus.png) |
| **iPhone · premier lancement** | **iPhone · trainer branché** | **iPhone · appareils connus, éteints** |
| ![](captures/appareils/iphone13-vide.png) | ![](captures/appareils/iphone13-branche.png) | ![](captures/appareils/iphone13-connus.png) |

(Captures du scénario `devices`, en serveur de dev : en production, le bouton « Trainer simulé » n'apparaît que sur les comptes de développement. Dans WebKit de Playwright, sans Bluetooth, les boutons de connexion sont grisés.)

- **Titre** : « Ton garage », ou « Ton garage est vide » (surtitre « Appareils · premier lancement ») tant qu'aucun appareil n'est connu ni branché. Dessous, sur ordinateur et iPad : l'état du Bluetooth, la note de reconnexion du lancement et le lien **« Ton trainer n'apparaît pas ? »**, qui ouvre l'aide (conseils de connexion, pilotage manuel).
- **Une affiche par appareil** (trainer : Col des Érables ; capteur cardiaque : rive du lac au couchant), et sur le bas une **plaque blanche** : rôle, nom, pastille d'état, consigne, boutons. L'aspect de l'affiche dit l'état ([`garage-model.ts`](../../src/ui/devices/garage-model.ts)) :

| Aspect | Quand | Affiche | Boutons |
|---|---|---|---|
| `live` (cardio seulement) | le trainer transmet le cardio, aucun capteur branché à part | « Cardio du trainer », pastille « Par le trainer » ; « Chercher un capteur » reste proposé (un capteur direct prime) |
| `live` | branché | dessin plein, halo et contour verts | trainer : pastilles ERG / SIM, pilotage, « Déconnecter » ; cardio : « Déconnecter » |
| `known` | connu, pas branché | dessin voilé, contour en pointillé | « Reconnecter » (noir), « Autre trainer / capteur », « Oublier » ; pilotage du trainer (ordinateur) |
| `empty` | aucun appareil | silhouette en pointillé ; contour orange pour le trainer | « Chercher mon trainer » (orange), « Chercher un capteur » |

- **Consigne** : « Allume-le et pédale quelques tours pour le réveiller » (aucun trainer) ; « … il se reconnecte seul » quand la reconnexion du lancement le guette ; sinon « Allume-le, puis touche « Reconnecter » » ; « Connexion en cours… » ; « La connexion a échoué… ». Le conseil du modèle de trainer (mise à jour du firmware…) s'affiche sous le pilotage, trainer branché.
- **Trainer simulé** : bouton proposé en développement (`import.meta.env.DEV`), pour les essais et les scénarios de bout en bout, et en ligne aux comptes de développement (`dev` dans D1, depuis le 27/11/2026) et, sans compte, sur les aperçus de branche (depuis le 23/12/2026, pour essayer un changement sur son téléphone sans matériel) (`src/domain/devices/simulator-access.ts`).
- **Téléphone en paysage** (tactile, 600 px de haut ou moins) : deux **moitiés d'écran bord à bord** (pas de carte flottante), la barre du haut posée dessus : « Accueil » et « ? » (l'aide) à gauche, le titre en pastille au centre, le compte à droite. Le pilotage ne se règle qu'une fois le trainer branché ; l'aide s'ouvre en plein écran.
- Le coureur (masse, FTP, zones) n'est plus sur cet écran : sa fiche s'ouvre depuis l'accueil (la pastille du coureur, puis « Ta fiche » dans la [progression](progression.md)).

### Zwift Cog

Depuis le 3 décembre 2026, proposition **A · dans l'affiche du trainer**.

- **Sans Cog** (rien ne permet de détecter le pignon) : un seul lien, « J'ai un Zwift Cog », parmi les boutons de l'affiche du trainer. Le toucher déclare le Cog et ouvre sa fenêtre.
- **Cog déclaré** : sur le dessin, le pignon unique remplace le moyeu ; une ligne « Zwift Cog · plateau 34 » suivie de l'état de la manette ([`cog-model.ts`](../../src/ui/devices/cog-model.ts)) ouvre la fenêtre.
- **Fenêtre** (plein écran sur téléphone) : plateau (− / +, 22 à 60 dents), manette Click (état, « Connecter », « Ajouter la 2ᵉ manette », « Reconnecter la manette », « Déconnecter », « Oublier »), qui applique le braquet, et « Je n'ai plus de Cog » (coupe les vitesses virtuelles et oublie la manette). Fenêtre ouverte, un appui sur la manette allume le bouton dessiné sans changer de vitesse.
- **Manette retenue** (`mamoulinette.shifters`, deux au plus) : retrouvée au lancement si le Cog est déclaré et que le navigateur rend les appareils autorisés (`getDevices`), attendue tant qu'elle dort. « Déconnecter » la garde, « Oublier » non. Non essayé sur une vraie manette.

### Course à pied

Ajoutée le 1er décembre 2026 ([course-a-pied.md](course-a-pied.md)). Un **interrupteur « Vélo · Course à pied »** sous le titre (à la place du titre sur téléphone) change les affiches montrées ; le choix est retenu sur l'appareil (`mamoulinette.sport`).

- **Course** : trois affiches, **Tapis de course** (tapis sur sa colline), **Capteur de foulée** (chaussure et capteur sur la piste) et le **capteur cardiaque**, commun aux deux sports. Sur téléphone, trois tiers bord à bord.
- Mêmes aspects (`live`, `known`, `empty`), mêmes boutons que le trainer : « Chercher mon tapis » (orange, comme le trainer), « Chercher un capteur » (discret : facultatif quand le tapis donne l'allure), « Reconnecter », « Autre… », « Oublier », « Déconnecter ». Branché, des pastilles disent ce que l'appareil sait faire : protocole du tapis (FTMS, WalkingPad, RSC) et inclinaison, puissance du capteur (Stryd).
- **Tapis simulé** : comme le trainer simulé (développement, aperçu de branche, compte de développement).
- **Aide** : le lien devient « Ton tapis n'apparaît pas ? » et la fenêtre donne les conseils de la course (applications à fermer, Bluetooth du tapis, capteur endormi, Windows).
- **Intitulé du cardio** : « Cardio · facultatif » en course (trois affiches), « Cardio » seul sur téléphone, pour tenir sur une ligne.
- Tapis et capteur connus sont retrouvés au lancement comme le trainer ; sans trainer connu, l'application passe à l'accueil dès qu'un appareil de course est reconnecté.
- **Proposée à tous depuis le 2 décembre 2026** (première version : course, récapitulatif, export). Le tapis simulé, lui, reste au développement et aux comptes de développement.
- Les pilotes du tapis et du capteur sont **chargés à part** (`src/infra/sensors/run-kit.ts`), dès que le garage montre la course : le lancement du vélo ne les paie pas.

### Bluetooth indisponible

Quand le navigateur a Web Bluetooth mais ne peut pas s’en servir, une modale le dit sur l’écran Appareils (plein écran sur téléphone), avec les étapes propres à l’appareil, chacune illustrée (sur Mac, deux vraies captures de macOS 15 en français, `src/assets/bluetooth/`, prises sur un Mac de GitHub Actions ; à refaire si Apple change ces pages ; les étapes sont alors l’une sous l’autre, captures en pleine largeur). Détection : `getAvailability()` (au chargement, au changement signalé, au retour sur la page) et message d’une connexion ratée. Une page web ne peut pas allumer la radio : sur Mac et Windows, un bouton ouvre les réglages du système après confirmation du navigateur ; l’adresse d’un réglage de Chrome se copie. « Fermer » reste toujours possible, la détection pouvant se tromper.

## Accueil

Refonte du 19 novembre 2026 : voir [accueil-refonte.md](accueil-refonte.md) (maquettes, décisions, implémentation). En bref :

- **Ordinateur** : fond crème ; en-tête avec la marque, la navigation en pastille (page courante en noir) et, à droite, les pastilles Appareils (points Trainer et Cardio, bordure pointillée tant que rien n'est connecté), coureur (niveau, FTP et masse ; ouvre la [progression](progression.md), qui mène à la fiche) et Strava. Dessous, un tableau de 12 colonnes : le **monde** (scène dans une carte, nom du parcours, barre « Ta sortie » et **Rouler**), les **parcours** en quatre vignettes, et la **colonne des séances** (filtres, Sortie libre, séance choisie dépliée avec profil, FTP et chiffres, autres séances repliées).
- **iPhone en paysage** (tactile, 600 px de haut ou moins) : la scène nette en fond, le monde centré avec le sélecteur de parcours ‹ ›, **Rouler** en pilule ; la carte Séance (bas gauche) ouvre le panneau des séances, la pastille Appareils est en bas à droite ; la navigation est une pastille d'icônes en haut à droite, suivie du médaillon.
- La scène suit le parcours retenu ; le radar n'est plus sur l'accueil (il reste sur Appareils).

### Fonds et logo

- **Fonds** : trois scènes SVG ([`src/ui/home/home-scenes.ts`](../../src/ui/home/home-scenes.ts)) — Rive du lac (couchant), Quais de nuit, Col des Érables (automne) — qui se relaient **toutes les minutes** par fondu de 1,6 s ([`src/ui/home/home-background.ts`](../../src/ui/home/home-background.ts)), en repartant d'une scène tirée au hasard. Le titre et la description suivent l'image. Ils nomment l'ambiance : le seul parcours réellement roulé reste « Colline ». Sans mouvement si le système le demande.
- **Logo** « Ma Moulinette » (2026-12-30) : le M de « Le M des cols », sans son fond bleu ciel (la neige grisée pour se lire sur la pastille claire), puis « ma moulinette » en minuscules (Outfit, converti en tracés : aucune police à charger). Au survol, le M fait un petit saut. Sur le rail des séances (téléphone), le M seul. Balisage dans `index.html` (`#logo-m-trace`, `#logo-nom-trace` et chaque barre du haut), style `.logo` dans `home.css`. Remplace le « m » à deux arches (2026-12-27).
- **Icône de l’application** « Le M des cols » (2026-12-04, rétablie le 2026-12-30) : un M taillé en deux sommets à facettes, orange aux sommets enneigés, sur un ciel clair. Source `public/favicon.svg`, PNG refaits par `node tools/assets/app-icons.cjs`.

## Style

Thème **« Doux »**, défini par des jetons dans [`src/style.css`](../../src/style.css) :

- **Clair** : fond crème `#F4EDE3`, cartes `#FFF`, texte `#14171A`, texte atténué `#4F5865`, accent orange brûlé `#C2410C` (texte blanc dessus, 5,2:1), rayon des cartes 24 px, ombres chaudes (`--shadow-card`, `--shadow-nav`). **Nuit** (thème du système) : ardoise d'avant, accent `#FF8743`.
- **Écrans posés sur la scène (Accueil, Appareils, Séances)** : palette claire **fixe**, quel que soit le thème du système, comme le HUD qui reste en verre sombre (`hud.css`). Le radar est une **tuile claire** (fond crème dégradé, bulles blanches, médaillon cerclé de l'accent orange), à couleurs fixes elle aussi ; le vert, le rose, le gris et le rouge y disent l'état des appareils. La menthe reste celle du jeu (HUD, invite plein écran).
- **Navigation** : une seule pastille flottante en bas, au centre (`.home-nav`, règles dans `style.css`), icônes 18 px et libellés, onglet courant à l'accent. Exceptions : la **Sortie** n'a pas de pastille (elle recouvrirait le HUD) : sa navigation est dans le menu contextuel ([sortie.md](sortie.md)) ; sur **Séances en téléphone paysage** elle redevient un rail vertical à gauche (la hauteur est trop rare).
- Les quatre écrans sont plein écran. La barre du haut de l'ancienne Sortie (marque, navigation, pastilles d'état) a été supprimée le 2026-11-12.
- Titres en Barlow Condensed (polices `@fontsource`). Les liens suivent l'accent.

## Plein écran sur téléphone

Code : balisage `#rotate-hint` et `#install-hint` en tête de [`index.html`](../../index.html), style dans `style.css` (« Mode application sur mobile »), comportement dans [`src/ui/shared/app-shell.ts`](../../src/ui/shared/app-shell.ts).

Deux chemins, choisis d'après ce que le navigateur sait faire (détection de capacité, jamais de marque) :

- **Le navigateur permet le plein écran** (Android, iPad, ordinateur) : le premier toucher passe en plein écran paysage ; le bouton **Passer en plein écran** de l'invite le refait.
- **Il ne le permet pas** (tous les navigateurs sur iPhone, qui partagent le moteur de Safari) : aucune page ne peut y masquer les barres du navigateur. Seule l'application **lancée depuis l'écran d'accueil** s'affiche sans elles. Un **guide d'installation** recouvre alors l'application à chaque lancement dans le navigateur, en portrait comme en paysage : Partager, « Sur l'écran d'accueil », puis ouvrir Ma Moulinette depuis son icône. « Continuer dans le navigateur » l'écarte pour la session ; le bouton de l'invite, devenu **Comment passer en plein écran**, le rouvre. Lancée depuis l'écran d'accueil, l'application n'affiche ni guide ni bouton.

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-11-12 | Le guide d'installation remplace l'astuce d'une ligne qui n'apparaissait que sous l'invite à tourner. Il passe avant elle et se lit dans les deux orientations. | L'astuce disparaissait dès que le téléphone était tourné, et ne disait ni où trouver Partager ni qu'il faut ensuite ouvrir l'application depuis son icône : sur iPhone, on restait dans Safari, barres visibles. |
| 2026-11-12 | Icône d'écran d'accueil en PNG (`public/apple-touch-icon.png`, 180 px, fond plein). | iOS n'accepte pas l'icône SVG du manifeste : sans elle, l'icône installée est une capture de la page. |

**Invite à tourner** (téléphone tenu en portrait) : un voile translucide (flou, halo menthe) recouvre l'application, qui reste visible derrière ; au centre, une carte de verre : téléphone qui bascule du portrait au paysage, « Mets ton téléphone à l'horizontale », une phrase d'explication et le bouton décrit ci-dessus. L'invite disparaît dès que le téléphone est à l'horizontale. Animations coupées si le système demande moins de mouvement.

Ce qui rend l'application plein écran une fois installée sur iPhone : `apple-mobile-web-app-capable`, la barre d'état `black-translucent` et `viewport-fit=cover` dans `index.html` ; l'orientation paysage du manifeste n'y est pas appliquée, d'où l'invite à tourner, qui reste active.

## À faire

- **Plein écran sur iPhone** : le guide d'installation est vérifié en émulation (tactile, sans API de plein écran, portrait 390 × 750 et paysage 844 × 340, puis mode installé). Reste à l'essayer sur un vrai iPhone : libellés du menu Partager selon la version d'iOS, absence de barres une fois lancé depuis l'écran d'accueil.
- Le portrait du coureur est **rendu au chargement d'après `avatar.glb` et `bike.glb`** ([`src/render/riders/rider-portrait.ts`](../../src/render/riders/rider-portrait.ts), même classe `Rider` que la sortie) : il suit donc toute évolution de l'avatar, sans image à régénérer. `src/assets/rider-portrait.jpg` n'est plus qu'un repli (premier lancement d'une version, le temps du rendu ; rendu impossible). Il montre le même coureur avec le même cadrage, produit par le même code : `node tools/assets/rider-portrait-fallback.cjs`, à relancer après tout changement de l'avatar ou du vélo (refait le 16 novembre 2026 : l'ancien montrait encore l'avatar au maillot bleu, sur son vélo jaune). Reste à rendre l'avatar personnalisable (maillot, couleurs).
- Un seul monde existe : la sélection de mondes (Col des Érables, Rive du lac, Quais de nuit) de la maquette B n'est pas reprise.
- Le visuel du parcours est un dessin SVG ; à remplacer par un rendu de la scène 3D.
- Thème « Doux » : vérifié en émulation (téléphone en paysage 863 × 360, portrait 800 × 1100, ordinateur 1280 × 720) ; reste à l'essayer sur un vrai téléphone. L'écran Appareils a une palette claire fixe (comme l'accueil), il ne suit plus le thème nuit. Le HUD est passé au verre clair « Doux » le 2026-11-18 ([hud.md](hud.md)).
