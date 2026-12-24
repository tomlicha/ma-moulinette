# Scénarios de bout en bout

Trois parcours pilotés dans un vrai navigateur (Chromium, via Playwright) contre le serveur de dev. Ils servent à deux choses :

1. **Vérifier** que l'application fait ce qu'elle doit : chaque étape contrôle ce que le geste doit avoir produit (boutons, textes, journal, erreurs de la page).
2. **Comparer avant et après** une refonte : chaque scénario écrit une trace (états, journal, DOM) que `compare.mjs` met en regard d'une autre. C'est ainsi qu'ont été validés les découpages de `main.ts` et de l'éditeur (docs/architecture.md).

| Scénario | Ce qu'il couvre | Durée |
|---|---|---|
| `boot` | Démarrage de la composition sur ordinateur et iPhone 13 paysage : aucune erreur de la page, accueil affiché, chaque écran s'ouvre. Détecte un module de composition mal ordonné | ~25 s |
| `app` | Trainer simulé : connexion, sortie libre, ERG manuel, séance (intensité par 1 %, raccourcis clavier + − Espace, pause, bloc suivant, ERG relâché puis repris), arrêt, récapitulatif, perte du trainer en pleine sortie et reprise | ~2 min |
| `autostart` | Démarrage au premier coup de pédale : sortie libre, arrêt volontaire non défait, séance choisie sur l'accueil, séance arrêtée non relancée | ~25 s |
| `account` | Compte contre un serveur de comptes simulé : visiteur, connexion Strava par la page web ou par l'app (Android), connexion de développement, nom à valider (refusé, erreur, accepté), menu, déconnexion ; « Mes données » : liens légaux, suppression du compte (panne, appareil gardé ou effacé) et pages légales ; sur iPhone couché (844 × 390), bouton Strava, pastille et menu Final Surge visibles sur Accueil, Appareils et Séances | ~15 s |
| `nolio` | Nolio : ligne du menu et boutons cachés sans application Nolio, fenêtre de connexion (autorisation refusée puis acceptée), import dans la bibliothèque, « Envoyer à Nolio » depuis l'éditeur, bouton d'envoi de la sortie, déconnexion qui retire les séances importées. Serveur simulé ; fidélité au vrai Worker : `src/server/nolio.test.ts` | ~20 s |
| `intervals` | intervals.icu : ligne du menu (cachée sans clé de chiffrement), fenêtre à clé d'API chargée à la première ouverture, clé refusée puis acceptée, import dans la bibliothèque, « Envoyer à intervals.icu » depuis l'éditeur (jour proposé, refus dit en clair, compte non relié qui mène à la connexion), bouton d'envoi de la sortie qui suit le compte, déconnexion, clé jamais gardée. Serveur simulé ; fidélité au vrai Worker : `src/server/intervals.test.ts`. L'envoi du FIT lui-même est vérifié par `src/app/ride-export.test.ts` | ~20 s |
| `integrations` | Fenêtres Final Surge et TrainingPeaks du menu du compte, serveur simulé, toucher émulé « à la Safari » (le bouton ne prend pas le focus : le menu ne doit pas se refermer avant le clic ; il se ferme au toucher hors du compte) : code chargé à la première ouverture seulement (budget du lancement), réouverture sans doublon, connexion refusée puis acceptée, bilan de l'import, séance rangée dans la bibliothèque, resynchronisation sans changement, déconnexion, menu après rechargement, mot de passe jamais gardé ni envoyé ailleurs que dans `connect`. La fidélité du serveur simulé au vrai Worker est vérifiée à part (`src/integration/trainingpeaks-contract.test.ts`) | ~15 s |
| `garmin` | Garmin Connect : ligne du menu du compte (cachée quand le serveur n'a pas les clés), fenêtre chargée à la première ouverture, connexion dans une fenêtre qui se referme seule, puis « Envoyer à Garmin » depuis l'éditeur (sur téléphone, depuis le menu « ⋯ ») : réserves montrées avant l'envoi, séance et date reçues par le serveur, envoi sans calendrier, refus de Garmin dit en clair, compte non relié qui mène à la connexion, déconnexion qui prévient le serveur. Garmin et le Worker sont simulés ; la fidélité du Worker est vérifiée par `src/server/garmin.test.ts` | ~15 s |
| `planreturn` | Renvoi d'une séance planifiée à sa plateforme, serveur simulé, trainer simulé : séance TrainingPeaks importée menée au bout, envoyée seule et posée sur la séance prévue (« Réalisée sur TrainingPeaks ») ; séance Final Surge arrêtée avant la fin, proposée, refusée puis renvoyée ; modèle livré, rien. Vérifie le corps reçu (FIT en base64, nom, jour, séance) et la pastille entière dans l'écran. Captures `.e2e/planreturn-<profil>-*.png` | ~15 s (WebKit) à ~3 min (Chromium : sans GPU, le flou du bilan sur la 3D ne rend qu'une image toutes les 5 s) |
| `ridelog` | Carnet des sorties, compte et serveur simulés, trainer simulé : la sortie écrite sur l’appareil pendant qu’on roule, marquée « simulée », envoyée au compte à l’arrêt, gardée après rechargement sans être renvoyée | ~50 s |
| `lastride` | Sauvegarde de la dernière sortie, compte et serveur simulés, trainer simulé : deux minutes roulées, envoi refusé par une panne puis parti au retour du réseau, pastille et fenêtre de l’accueil (dans l’écran, cibles de 44 px), téléchargement du FIT, appareil neuf qui la synchronise (Strava et intervals.icu d’un seul bouton) sur un clic seulement, visiteur sans pastille ni appel. Captures `.e2e/lastride-<profil>.png` | ~3 min |
| `progress` | Progression, carnet pré-rempli et trainer simulé (ses sorties comptées pour l’essai) : niveau sur la pastille du coureur sans rien recouvrir, écran Progression (sorties, records, barème à la place des records sur écran bas, fiche du coureur par-dessus, retour), puis une sortie et ses points au récapitulatif : colonne à droite à 1 100 px et plus, bandeau et « Détail » en dessous ; rien qui dépasse ni défile. Captures `.e2e/progress-*-<profil>.png` | ~1 min, davantage sur un runner chargé |
| `gears` | Vitesses virtuelles du Zwift Cog : interrupteur, plateau (bornes, arrondi), boutons, clavier (seulement sur la Sortie), butées, mémoire au rechargement ; manette Zwift Click (faux Bluetooth) : connexion depuis le menu de la sortie, appuis + et −, déconnexion | ~10 s |
| `recap` | Récapitulatif et envoi à Strava (aperçu `?recap=…`, envoi simulé) : compte à rebours, envoi automatique, suspension par un geste, Continuer et Échap, Strava à connecter, refus puis nouvel essai, pas de relais | ~2,5 min (la page, chargée de rendu 3D, tient mal les délais) |
| `runcalib` | Étalonnage de fin de course (aperçu `?recap=course`) : lien « Étalonner », feuille qui suspend l'envoi et propose la distance comptée, distance absurde ou illisible refusée en clair, distance plausible qui corrige le bilan et affiche « Étalonné × … », Échap qui ferme la feuille sans fermer le bilan ; feuille entière dans l'écran, cible de 44 px. Captures `.e2e/runcalib-<profil>.png` | ~15 s |
| `bluefy` | Bluefy sur iPad (taille et agent de l'iPad ; dans le moteur de Safari avec `--profile ipad`) : un faux Bluefy à l'API minimale (ni `BluetoothUUID`, ni `getDevices`, ni `watchAdvertisements`, `writeValue` seul, UUID en majuscules) et un faux KICKR FTMS. Pas d'écran d'arrêt, connexion par « Rechercher un trainer », mesures, consigne ERG écrite sur le Control Point ; après rechargement, trainer connu et reconnexion d'un clic. Ce qu'on suppose de Bluefy reste à confirmer sur un vrai iPad | ~20 s |
| `gate` | L'écran qui envoie vers un navigateur qui a le Bluetooth (rétabli par `mamoulinette.dev.gate` : les navigateurs pilotés passent outre sinon) : Safari sur Mac → Chrome ou Edge ; iPhone 13 (844 × 390, bord à bord) et iPad sans Bluetooth → Bluefy avec le lien App Store ; Échap ne le ferme pas ; tout tient sans défilement. Bluefy sur iPhone entre dans l'application, sans guide d'installation. Captures `.e2e/gate-*.png` | ~15 s |
| `resolution` | Netteté de la vue de la route : horloge des images truquée, un passage à 20 i/s baisse la densité de pixels, puis des images à l'heure à 30 i/s (et dix minutes sautées) la font revenir à celle du départ. En peloton (8 coureurs virtuels), les ombres s'allègent d'abord ; resté lent au plancher, elles sont retirées, et le restent après rechargement | ~30 s, des minutes sous WebKit |
| `gpu` | Perte du contexte WebGL de la vue 3D : trois reprises sur un canevas neuf, puis renoncement | ~15 s |
| `finish` | Porte d'arrivée : séance de 70 s menée au bout avec le trainer simulé ; la guirlande en vue avant la fin, puis le récapitulatif qui attend le passage sous elle ; en route, la barre du palier en cours à la couleur de sa zone. Captures `.e2e/finish-<profil>-*.png` | ~80 s |
| `group` | Suivre un coureur (iPhone 13 paysage 844 × 390 plein écran), salle simulée : icône sur la ligne d'un coureur proche, panneau du suivi avec l'écart, être suivi et refuser, arrêter, fin du suivi, réglage « me rejoindre ». Captures dans `.e2e/group-*.png` | ~90 s |
| `online` | Rouler avec d'autres depuis l'accueil (iPhone 13 paysage 844 × 390), salle simulée : pastille « En ligne », panneau (coureurs, recherche sans accents, groupes), amis et invitation « ouvre une séance », blocage sans trainer, rejoindre un coureur en sortie, créer une séance de groupe, salle d'attente, échauffement, pastille du départ, « Partir maintenant » et grand décompte, bascule, séance verrouillée (ni pause ni palier), quitter. Captures dans `.e2e/online-*.png` | ~90 s |
| `calendar` | Calendrier « À venir », compte, rendez-vous et salle simulés : le calendrier au mur du garage (point le jour même), la pastille « Salle ouverte », le panneau (séance du jour, rendez-vous), « J'y serai » et son retrait, l'agenda (.ics), programmer (heure passée refusée), annuler en deux touches, la salle d'attente (bloquée sans trainer), la pastille de l'ancien menu, le visiteur sans compte ; panneau dans l'écran, cibles de 44 px. Captures `.e2e/calendar-*.png` | ~1 min |
| `route` | Carrefour en séance de groupe (iPhone 13 paysage) : le groupe est créé « en retard » pour arriver à 300 m du premier carrefour ; en créateur, les touches sont ouvertes, le choix part à la salle et revient ; en suiveur, les touches sont grisées et la route du créateur est retenue. Captures `.e2e/route-*.png` | ~70 s |
| `passing` | Dépassements (salle simulée) : le joueur double un coureur arrêté en déboîtant à gauche puis se rabat ; de même avec quelqu'un en face, puis avec trois coureurs groupés ; jamais il ne franchit la ligne centrale ni ne saute d'une image à l'autre. Lit `data-lane` sur le canevas | ~80 s |
| `bluetooth` | Bluetooth indisponible, avec un faux `navigator.bluetooth` : radio éteinte (panneau, étapes, lien des réglages sur Mac seulement parmi les profils, plein écran sur téléphone, cibles de 44 px), fermeture, coupure et retour de la radio, sélecteur fermé, navigateur qui interdit le Bluetooth, rapport envoyé à l'issue ; faux trainer qui annonce 0 W en pédalant, puis coupure en route : chaque ligne de diagnostic arrive au serveur. Captures `.e2e/bluetooth-<profil>-*.png` | ~25 s |
| `devices` | Écran Appareils, « Ton garage » : premier lancement (silhouettes, « Ton garage est vide »), aide (plein écran sur téléphone), trainer simulé branché puis débranché, appareils connus mais éteints, retour à l'accueil ; à chaque étape, affiches dans l'écran, cibles de 44 px, bord à bord sur téléphone, plus de radar ni de fiche du coureur. Captures `.e2e/devices-<profil>-*.png` | ~12 s |
| `alpe` | L'Alpe d'Huez, dans le monde des Érables : la carte élargie et son profil tiennent dans l'écran ; son choix parmi les parcours (vignette, ou flèches ‹ › sur téléphone couché ; cibles de 44 px), titre, « Monde · Oisans · Été », crédits OpenStreetMap et IGN, profil, longueur et montée de l'aller-retour ; une sortie avec le trainer simulé, dont le HUD nomme la D 211 ; le choix gardé au rechargement ; retour au Col des Érables sans erreur de la page. Le téléphérique (au bout de 14 km) est couvert par les tests unitaires | ~20 s |
| `tremblant` | Le parcours vélo de l'IRONMAN 70.3 Mont-Tremblant, dans le monde des Érables : son choix parmi les parcours (vignette à son propre dessin, ou flèches ‹ › sur téléphone couché ; cibles de 44 px), titre, « Monde · Laurentides · Automne », crédits OpenStreetMap et Ressources naturelles Canada, profil, longueur (90 km) et montée ; la carte, cadrée sur les Érables et Mont-Tremblant (la station, Labelle, Saint-Jovite, Lac-Supérieur), et son profil tiennent dans l'écran ; une sortie avec le trainer simulé ; le choix gardé au rechargement ; retour au Col sans erreur de la page. Les trois demi-tours et les carrefours sont couverts par les tests unitaires | ~20 s |
| `montreal` | Le circuit du Grand Prix Cycliste de Montréal, dans le monde des Érables : son choix parmi les parcours (vignette à son propre dessin, ou flèches ‹ › sur téléphone couché ; cibles de 44 px), titre, « Monde · Mont Royal · Fin d’été », crédits OpenStreetMap et Ressources naturelles Canada, profil, longueur (12,6 km) et montée ; la carte, cadrée sur les Érables et Montréal (La Rive, la ligne d’arrivée, l’Université de Montréal), et son profil tiennent dans l'écran ; une sortie avec le trainer simulé, la vue 3D de la ville construite (capture `.e2e/montreal-<profil>-ville.png`) ; le choix gardé au rechargement ; retour au Col sans erreur de la page. Le demi-tour de l'avenue du Parc et les carrefours sont couverts par les tests unitaires | ~20 s |
| `schedule` | Séances planifiées et archive, bibliothèque datée autour d'aujourd'hui : groupes (en retard, du jour, 7 prochains jours, pas au-delà), date sous le titre, archive et filtres, « Remettre à faire », liste de l'accueil, rien qui déborde en largeur. Captures `.e2e/schedule-<profil>-*.png` | ~10 s |
| `monde` | Le monde se peuple : une sortie au Col des Érables avec le trainer simulé, la vue 3D construite, des arbres, des buissons, des herbes et des rochers semés autour du cycliste, sans erreur de la page. Capture `.e2e/monde-<profil>.png` | ~20 s |
| `pente` | La route qui se cabre : la vraie vue 3D du Col des Érables posée à l'arrêt (`tools/perf/ride-bench.html?pose`), plate au départ, relevée en côte, abaissée en descente (`data-bend` sur le canevas), sans erreur de la page ni des shaders. Captures `.e2e/pente-<profil>-*.png` | ~1 min, des minutes sous WebKit |
| `cabines` | Cabines célestes : une sortie de la Route Arc-en-Ciel avec le trainer simulé jusqu'à l'ascenseur, le ciel qui passe à la galaxie pendant la montée (`data-cosmos` sur le canevas), le bandeau « Gare céleste », le ciel du parcours revenu à l'arrivée ; puis le téléphérique de l'Alpe, à 14 km, sur la vraie vue 3D posée au départ, à mi-trajet et à l'arrivée (`tools/perf/lift-bench.html`). Captures `.e2e/cabines-<profil>-*.png` | ~2,5 min |
| `noel` | Décor de Noël, recalculé dans le navigateur du profil : aucun sapin, sucre d’orge, bonhomme, cadeau ni poteau de guirlande sur une chaussée | ~5 s |
| `editor` | Écran Séances, sur ordinateur et sur iPhone en paysage (844 × 390, plein écran) : étagère, glisser-déposer, clavier, annuler/rétablir, enregistrement, bibliothèque, saisie exacte | ~60 s |
| `tribike` | Vélo de triathlon au vestiaire du garage : les neuf emplacements de la partie « Vélo » (cibles de 44 px, dans l’écran), le modèle, livré sur ses roues à rayons, et ses options (roue avant à bâtons, roue pleine, bidon de prolongateurs, bidon de selle) gagnées puis portées, le modèle de triathlon pas chargé au lancement, retour au vélo de route qui retire les options, puis une sortie avec le trainer simulé ; au niveau 5, les deux roues proposées, l’essai qui ne garde rien et la prise. Captures `.e2e/tribike-<profil>-*.png` | |
| `journey` | L'ordinateur du garage, « le trajet », comptes et intégrations simulés : visiteur (huit cartes fermées, bouton Strava), compte relié (cartes allumées, traits, nombre de services), carte qui ouvre la fenêtre du service et reprend le focus, connexion qui arrive sans le déplacer, déconnexion de Strava sans rouvrir, comptes en panne ; à chaque étape, rien qui défile ni ne sort de l'écran, cibles de 44 px. Captures `.e2e/journey-<profil>-*.png` | ~20 s |
| `news` | Carte des nouveautés : un repère ancien la fait s’ouvrir à l’accueil (sans défilement, boutons de 44 px dans l’écran, plein écran sur téléphone couché) ; « C’est parti » acquitte tout et elle ne revient pas au lancement suivant | ~15 s |
| `update` | Changement de version (vrai service worker : le scénario construit l'application, la sert en deux versions et ignore le serveur de dev) : première version sans pastille ; après publication de la seconde et F5, la seconde attend et l'ancienne garde la main (F5 ne suffit pas), l'invitation en grand s'ouvre (sans défilement, boutons de 44 px, plein écran sur téléphone couché) ; « Plus tard » la ferme jusqu'au prochain lancement, la pastille « Mettre à jour » reste (cible de 44 px, dans l'écran, absente de l'écran Appareils) ; un toucher (pastille, ou bouton de l'invitation) recharge sur la seconde version depuis le cache, sans réseau, l'ancien cache supprimé ; repli : worker en attente muet, au bout de 3 s worker et caches sont purgés et l'application revient du réseau | ~25 s |

Aucune connexion Bluetooth ni compte n'est nécessaire : le trainer est le simulateur de l'application, et le serveur de comptes est simulé (visiteur déconnecté).

## En CI

`.github/workflows/e2e.yml` lance un job par appareil **et par étape**, tous en parallèle (`desktop`, `mac`, `pixel9` dans Chromium ; `iphone13`, `ipad` dans WebKit ; étapes : rapides, seuls, perte GPU, récapitulatif ; « seuls » joue la vue 3D en rendu continu, les scénarios qui suivent l'horloge réelle — `route`, `group`, `online`, `passing`, `finish`, `resolution`, `bluetooth` — et ceux qui construisent la vue de Montréal — `montreal`, `hiver` —, liste `ALONE` d'impact.cjs, un à la fois, la machine pour eux ; les « rapides » en jouent 3 à la fois). Les jobs tournent dans l'image officielle `mcr.microsoft.com/playwright:v<version>-noble` (navigateurs et dépendances déjà installés : plus de `playwright install`, qui prenait 5 min sous WebKit et jusqu'à 26 min les jours de miroir apt lent). La version de l'image et `PLAYWRIGHT_VERSION` de `e2e.yml` vont ensemble : on les change ensemble. **Quels scénarios** y tournent dépend de l'événement :

- **Pull request : seulement ceux que le diff touche.** Le job `select` lance `node tools/e2e/select.cjs --base <base>`, qui compare les fichiers changés à la carte [impact.cjs](impact.cjs) (un bloc de globs par scénario) et passe la liste aux jobs d'appareil, en quatre étapes, chacune son job (matrice calculée par `select.cjs`, `buildMatrix` d'impact.cjs) : rapides, vue 3D (`app`, rendu continu), perte GPU (`gpu`, la plus lente sous WebKit sans GPU), long (`recap`, desktop seulement). Règles : un fichier de **cœur** (composition `index`/`wiring`/…, stockage, `src/shared`, `package.json`, `vite.config.ts`, `lib.cjs`/`run.cjs`/`select.cjs`/`impact.cjs`, `e2e.yml`) rejoue **tout**, sauf deux cas jugés sur le contenu : `package.json` dont seuls des scripts que les e2e n'exécutent pas ont changé (rien), et `impact.cjs` dont seuls des blocs de `SCENARIOS` ont changé (les scénarios de ces blocs) ; un fichier de `src/` qu'aucun bloc ne désigne joue la **fumée** (`boot`, `autostart`) ; docs, tests unitaires, nouveautés, serveur, autres workflows : **rien** (les jobs d'appareil sont alors ignorés). Un scénario modifié se rejoue lui-même.
- **`main`, chaque nuit (3 h 17 UTC) et à la demande : tous les scénarios**, `recap` compris (desktop seulement, pas encore mesuré sur les quatre autres profils). C'est le filet de ce que la carte laisserait passer.

Voir ce qu'une branche déclencherait : `node tools/e2e/select.cjs --base origin/main` (liste et raison de chaque scénario). **Nouveau scénario** : ajoute son bloc dans `SCENARIOS` de `impact.cjs` (`impact.test.ts` échoue sinon) ; `run.cjs` le trouve seul dans `scenarios/`. **Nouvelle fonctionnalité dans un dossier que la carte ne connaît pas** : ajoute ses globs au bloc de son scénario, faute de quoi la PR ne joue que la fumée et c'est la nuit qui l'attrape.

Un appareil en échec ne cache pas les autres (`fail-fast: false`) ; les traces de chaque job sont jointes à l'exécution en cas d'échec (`e2e-traces-<profil>-<étape>`).

## Le rendu 3D pendant les scénarios

Sans GPU, le navigateur dessine la 3D avec le processeur et la page ne répond pas pendant ce temps (mesure du 27 novembre 2026 sur un runner : une image en 1,3 s sur `desktop`, 3,4 s sur `mac`, qui a quatre fois plus de pixels). `newContext` demande donc à l'application (en développement seulement) de ne redessiner la scène que toutes les 30 s, à l'ouverture de la sortie et au changement de taille. Un scénario qui teste la vue 3D passe `fullRender: true` (`app`, `gpu`). Le rendu continu n'est donc vérifié que par ces deux-là.

## Les cinq appareils

Chaque fonctionnalité se teste sur cinq profils (règle de CLAUDE.md) : `desktop` (Chromium 1280 × 800), `mac` (Chromium sous macOS : Chrome et Edge ; Safari n'a pas de Bluetooth web, 1280 × 800), `pixel9` (Chromium Android, 915 × 412 paysage plein écran, tactile), `iphone13` (WebKit iOS, 844 × 390 plein écran, tactile) et `ipad` (WebKit iPadOS, 1194 × 834, tactile). Les profils sont définis dans [lib.cjs](lib.cjs) (`PROFILES`).

```
npm run e2e -- integrations --profile ipad     # un scénario, un appareil
npm run e2e -- boot account --profile all      # un tableau scénarios × appareils à la fin
```

- **Un scénario ne fixe jamais l'appareil** : il ouvre sa page par `openPage` ou `newContext` (lib.cjs), qui remplacent la taille et le moteur par ceux du profil. Les scénarios qui parcouraient eux-mêmes ordinateur et iPhone (`boot`, `editor`) n'exécutent que le profil demandé.
- Sans `--profile`, chaque scénario garde son appareil d'origine (Chromium) ; `--browser webkit` change seulement le moteur.
- Sur iOS, la page se déclare « installée » (`navigator.standalone`) : plein écran, sans l'invitation à installer, comme sur l'appareil.
- Avec `--profile all`, les traces vont dans un dossier par profil (`.e2e/last/<profil>/`).
- WebKit de Playwright est le moteur de Safari, pas Safari : le focus des boutons, les événements et la mise en page y sont ceux de Safari ; pas le plein écran réel ni les réglages du système.

## Installation

Playwright n'est pas une dépendance du projet (comme pour [tools/audit](../audit/README.md)) :

```
npm i --no-save playwright
npx playwright install chromium     # si aucun Chromium n'est déjà installé
npx playwright install webkit       # pour `--browser webkit` et les profils iphone13, ipad (le moteur de Safari)
```

## Lancer

```
npm run e2e                          # les trois scénarios
npm run e2e -- editor                # un seul (boot, app, autostart, account, integrations, garmin, intervals, nolio, gears, recap, gpu, editor, group, online, calendar, route, devices, planreturn, alpe, tremblant, montreal, bluetooth, passing)
npm run e2e -- integrations --browser webkit   # le moteur de Safari (npx playwright install webkit) ; défaut : chromium
npm run e2e -- --out .e2e/avant      # choisir le dossier des traces (défaut : .e2e/last)
npm run e2e -- --url http://localhost:5173/   # contre un serveur déjà lancé
```

Sans `--url`, le serveur de dev est lancé sur le port 5199 puis arrêté.

`--workers N` (ou `E2E_WORKERS=N`) joue N scénarios à la fois : chacun dans son processus et son navigateur, tous contre le **même** serveur de dev. Les plus longs partent d'abord (`durations.json`, durées relevées en CI ; un scénario absent du fichier compte 60 s), et les délais par défaut des gestes quadruplent (`E2E_TIMEOUT_FACTOR`, lib.cjs) puisque les scénarios se partagent le processeur : un délai ne coûte rien à un scénario qui passe. La sortie de chaque scénario arrive d'un bloc quand il a fini, et le journal se termine par la charge du processeur du poste. Sans l'option, un seul à la fois, comme avant. Un scénario écrit pour tourner en parallèle n'attend pas par un `sleep` fixe ce que la page met à afficher : il attend l'état (`waitForSelector`, `waitForFunction`) ; un runner chargé révèle sinon la course. Le code de sortie est non nul s'il y a un échec ; les échecs sont listés avec l'étape et la valeur trouvée. Les traces vont dans `.e2e/` (ignoré par git).

## Comparer avant et après une refonte

```
git stash                            # ou : git checkout <commit-d-avant>
npm run e2e -- --out .e2e/avant
git stash pop                        # ou : git checkout -
npm run e2e -- --out .e2e/apres
npm run e2e:compare -- .e2e/avant .e2e/apres
```

La comparaison ignore ce qui varie d'une exécution à l'autre : les chiffres du journal, l'ordre des lignes (la ligne « rendu 3D » surtout), le HUD en direct, les UUID, et le fond animé de l'écran Séances. Pour `editor`, le **DOM complet** de l'écran est comparé à chaque étape : une refonte qui ne doit rien changer à l'affichage doit sortir « identique ».

Sous Windows, `git stash pop` remet les fichiers en fins de ligne CRLF ; sans conséquence pour les scénarios.

## Écrire ou modifier un scénario

- Un scénario est un module `scenarios/<nom>.cjs` qui rend `{ trace, failures }` (voir `lib.cjs` : `openPage`, `Steps`). `Steps.mark(étiquette, attente)` prend un instantané et vérifie l'attente : un objet `{ champ: valeur | RegExp | fonction }`, ou une fonction `(instantané, précédent, relevé) => message d'erreur`.
- Rendre les attentes sur ce que le geste **fait**, pas sur des chiffres qui dépendent de la FTP ou des modèles livrés (sauf si c'est le but).
- Pour une attente qui dépend d'un délai (reconnexion du trainer simulé), attendre la condition (`waitText`) plutôt qu'une durée fixe.
- Les récapitulatifs ne s'ouvrent qu'au-delà de 60 s de sortie enregistrée : le scénario `app` attend (`waitRecording`) que le bouton d'export affiche 62 s.
- Le HUD ne se met à jour que sur l'écran Sortie (`#sortie`).
- iPhone : toujours en plein écran (844 × 390 en paysage), jamais dans la fenêtre Safari (voir CLAUDE.md).

