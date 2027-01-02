# Ma Moulinette

App d'entraînement home trainer (cyclisme, puis course à pied), avec rendu 3D, capteurs Bluetooth et multijoueur.

Point de départ : [docs/analyse-technique.md](docs/analyse-technique.md), l'évaluation technologique des 26 et 27 octobre 2026.
État d'avancement et prochaines étapes : [docs/roadmap.md](docs/roadmap.md).
Audits de performance, maintenabilité et visibilité (ordinateur et mobile) : [docs/audit/](docs/audit/README.md).
Source : https://claude.ai/artifact/DNwZzib59Z5B9rMruVJT1S

Orientation retenue : un cœur web unique en TypeScript (Three.js, WebGPU avec repli WebGL2), livré en PWA sur ordinateur et Android, et dans une coquille Capacitor sur iOS et Android. Pas d'app TV.

## PoC : connexion au home trainer

Premier PoC de l'analyse (PoC 1, capteurs), réduit à la connexion : appairage Web Bluetooth, lecture puissance, cadence, vitesse et cardio, pilotage ERG et SIM via FTMS.

```
npm install
npm run dev      # http://localhost:5173 dans Chrome ou Edge
npm test         # décodeurs et encodeurs de trames
```

- `src/infra/sensors/protocols/decoders.ts`, `control-point.ts` : décodage et encodage des trames FTMS, Cycling Power et Heart Rate, en TypeScript pur.
- `src/infra/sensors/ble/web-bluetooth.ts` : adaptateur Web Bluetooth ; repli en lecture seule sur Cycling Power si FTMS est absent.
- `src/infra/sensors/simulator.ts` : trainer simulé, pour développer sans matériel.
- Le journal de la page affiche les trames du Control Point et du Machine Status : à copier dans la matrice de compatibilité par modèle de trainer.

Web Bluetooth exige Chrome ou Edge et un contexte sécurisé (localhost ou HTTPS). Pour tester depuis un téléphone Android, exposer le serveur en HTTPS (tunnel ou certificat local).

### Résultat du PoC

| Trainer | Transport | Lecture | ERG | SIM | Notes |
|---|---|---|---|---|---|
| Wahoo KICKR (81B5) | Web Bluetooth, Chrome (Windows) | Cycling Power (1818) | oui | oui | Pas de FTMS exposé : contrôle par le service propriétaire Wahoo (`a026ee01…`, opcodes 0x42, 0x43, 0x46). Cache Bluetooth Windows à vider si les services paraissent obsolètes. |

Reconnexion automatique (coupure du KICKR en cours d'ERG) : 3,4 s et 3,7 s, du premier coup, avec rejeu de la consigne ERG (réponse du trainer : succès). Exigence ENF-06 : moins de 5 s. Deux mesures seulement ; presque tout le temps est pris par la connexion GATT et la découverte des services.

Le protocole Wahoo est repris du code de GoldenCheetah, sans documentation officielle. Il faut tester les autres marques en FTMS (voir la matrice de compatibilité de l'analyse).

### Sortie virtuelle et physique

`src/domain/sim/` : modèle physique vélo (puissance, pente, air, roulement, inertie), parcours bouclé et sortie à pas fixe de 50 ms, déterministe et sans dépendance au DOM, donc réutilisable côté serveur. Sur la page, « Démarrer la sortie » fait avancer ce modèle avec la puissance mesurée et renvoie la pente du parcours au trainer en mode SIM. L'aspiration derrière les autres coureurs est modélisée ([docs/design/salle.md](docs/design/salle.md)) ; l'inertie des roues et la limite d'adhérence ne le sont pas encore.

`src/infra/sensors/hub.ts` fusionne le trainer et la ceinture cardio ; les deux se reconnectent seuls après une coupure (60 s maximum).

### Export FIT et Strava

`src/infra/export/` : la sortie est enregistrée à 1 Hz (puissance, cadence, cardio, et vitesse, distance, altitude quand la sortie virtuelle tourne), en pause quand le trainer est déconnecté. « Exporter FIT » télécharge un fichier FIT Activity encodé avec le SDK officiel de Garmin (`@garmin/fitsdk`), chargé seulement à l'export.

Envoi à Strava, pour un coureur connecté avec Strava (voir « Multijoueur ») : sa sortie part sur son propre compte, avec les jetons obtenus à la connexion. **Sans compte**, l'application marche entièrement, seule et sans serveur : on roule seul, et « Exporter FIT » télécharge le fichier, à déposer soi-même où l'on veut.

1. Créer une application sur https://www.strava.com/settings/api avec « Authorization Callback Domain » = `localhost` (en ligne : `mamoulinette.com`).
2. Copier `.dev.vars.example` en `.dev.vars` et renseigner `STRAVA_CLIENT_ID` et `STRAVA_CLIENT_SECRET`.
3. `npm run dev:api` et `npm run dev`, « Connect with Strava » en haut à droite, puis « Envoyer à Strava » à la fin de la sortie.

Strava exige le `client_secret` pour l'échange et le rafraîchissement des jetons, et sa documentation ne prévoit pas PKCE : le secret ne peut pas vivre dans le navigateur. Le Worker (`worker/app.ts`, en local par `wrangler dev`) garde donc le secret, et les jetons de chaque coureur dans D1 ; la passerelle (`src/infra/export/strava/relay.ts`) travaille sur ceux du coureur connecté (`src/server/user-strava.ts`). Le relais du serveur Vite, avec sa clé du propriétaire et son fichier `.strava-tokens.json`, a disparu le 16 novembre 2026 : en local comme en ligne, c'est le même Worker.

Depuis le 1er juin 2026, un compte Strava avec abonnement payant est exigé pour créer une nouvelle application (niveau Standard ; les anciennes applications dès le 30 juin). Plusieurs médias le rapportent, avec un prix de 11,99 $ par mois aux États-Unis ; nous ne l'avons pas relu dans la documentation officielle. Une application Standard sert un athlète par défaut, et jusqu'à dix selon les sources : le palier réel de l'application s'affiche sur https://www.strava.com/settings/api.

Validé : l'export FIT dans la vraie page (fichier relu avec le décodeur de Garmin : intégrité, 0 erreur, puissance, cadence, cardio, vitesse, distance, altitude, sport `cycling` et sous-sport `virtualActivity`). Validés par Tom le 17 novembre 2026 : l'envoi à Strava, et l'ouverture du fichier dans Strava.

### Séances structurées

`src/domain/workout/` : lecture des fichiers `.zwo` (Zwift), `.erg` (watts) et `.mrc` (% de FTP), en TypeScript pur et sans DOM ; déroulement minuté de la séance ; consigne envoyée au trainer en ERG (immédiatement à chaque palier, au plus une fois par seconde pendant une rampe). Fichiers de référence dans `samples/workouts/`, également proposés dans la page (« Séance d'exemple »).

Sur la page : charger un fichier ou l'exemple, régler la FTP (mémorisée dans le navigateur, et synchronisée avec le compte s'il y en a un), puis « Démarrer la séance ». Pause, palier suivant, arrêt et intensité ±5 % sont disponibles en cours de route. Un palier libre (`FreeRide`, `MaxEffort`) relâche l'ERG, qui est repris au palier suivant. Désengager l'ERG à la main laisse la séance continuer sans consigne ; le réengager lui rend la main. Le temps de séance s'arrête quand le trainer est déconnecté.

Vérifié dans la vraie page avec le trainer simulé ; pas encore sur le KICKR.

### Écrans et connexion au lancement

L'application s'ouvre toujours sur l'**accueil**, d'où l'on va aux écrans **Appareils**, **Sortie** et **Séances**.

- Chaque appareil connecté (trainer, capteur cardiaque) est mémorisé dans le navigateur. Au lancement, l'application tente de les retrouver et de s'y reconnecter seule, puis passe à la sortie quand le trainer et les autres appareils connus ont répondu.
- Cette reconnexion sans clic repose sur `navigator.bluetooth.getDevices()`, détecté à l'exécution. Le Chrome de test (novembre 2026) ne l'expose pas par défaut : l'écran propose alors « Reconnecter KICKR 81B5 », un clic par appareil, avec un sélecteur limité à cet appareil. La coquille Capacitor (BLE natif) permettra la reconnexion vraiment automatique.
- **Séances** : un seul écran plein écran, dans la continuité de l'accueil ([docs/design/seances.md](docs/design/seances.md)). Bibliothèque (mes séances, modèles en lecture seule, recherche, import `.zwo`/`.erg`/`.mrc`) à droite, éditeur par blocs toujours actif à gauche (échauffement, palier, intervalles, rampe, libre, retour au calme) avec aperçu du profil, durée, puissance moyenne, intensité et charge estimées, validation, export `.zwo`. Les séances sont gardées dans le navigateur (`localStorage`) et, avec un compte, synchronisées entre ses appareils, comme la FTP, la masse et « Mes blocs » (`POST /api/sync`, [docs/design/compte.md](docs/design/compte.md#données-synchronisées)).
- **Thème « Doux »** (12 novembre 2026) : fond crème, cartes blanches arrondies, accent orange, navigation en pastille flottante en bas, scènes d'accueil conservées derrière un voile crème ; thème nuit suivant le système sur la Sortie. Sur téléphone en portrait, une invite translucide propose le plein écran et le paysage. L'écran Appareils est plein écran : carte titre, radar (toucher le médaillon règle masse, FTP et zones) et une carte « Capteurs » unique. Détails : [docs/design/accueil-appareils.md](docs/design/accueil-appareils.md).


### HUD de la sortie

L'écran Sortie est plein écran : le rendu 3D occupe toute la fenêtre, un bouton en haut à droite ouvre un menu (navigation, sortie, séance, pilotage manuel, export, rendu, journal), et le premier coup de pédale démarre la séance chargée, ou la sortie libre ([docs/design/sortie.md](docs/design/sortie.md)). Les mesures sont posées sur la vue 3D : parcours ou palier en haut à gauche, puissance (moyenne 3 s), FC, cadence et vitesse en haut au centre, profil du parcours ou de la séance en bas. Un encart à droite, sous le bouton du menu, montre les coureurs proches et la **carte de la position** (bascule Liste / Carte, route devant soi en haut) ; il passe seul sur la carte 250 m avant un carrefour, séance comprise, et nomme les routes proposées ([docs/design/sortie.md](docs/design/sortie.md#encart--coureurs-et-carte)). Panneaux en verre dépoli, police Barlow servie par l'application. `?quality=low` les passe sans flou. Spécification, décisions et jetons : [docs/design/hud.md](docs/design/hud.md).

### Multijoueur : comptes Strava et salle temps réel

Chaque coureur se connecte avec Strava ; il voit les autres rouler dans le monde. Le serveur ne simule rien : chaque client calcule sa position et l'annonce sur le réseau routier (route, sens, abscisse, route suivante), 4 fois par seconde ; la salle relaie un instantané à tous, et chaque client redessine les autres avec 200 ms de retard.

- `src/server/accounts.ts` : connexion Strava (un compte par athlète), cookie de session, nom affiché proposé (« Tom L. ») et validé par le coureur avant d'être montré aux autres. Les conditions de l'API Strava interdisent de montrer à un autre utilisateur les données d'un athlète : ni photo ni activité Strava n'est affichée.
- `src/server/room.ts` : la salle (arrivées, départs, états vérifiés, instantanés à 4 Hz) ; `worker/world-room.ts` la branche sur un Durable Object Cloudflare, avec mise en veille quand personne ne roule.
- `src/infra/net/` : protocole binaire (19 octets par état, pas de fréquence cardiaque), lissage des autres coureurs, client avec reconnexion. `src/domain/course/remote-track.ts` reconstruit la trajectoire d'un autre coureur.

Le compte est **facultatif** : sans lui, on roule seul et l'export FIT reste là. Il se montre dans l'ordinateur du garage sur l'accueil, et en haut à droite des écrans Appareils et Séances, en face de la marque : le bouton officiel « Connect with Strava », puis, une fois connecté, une pastille (initiale, nom, « En ligne · 3 autres coureurs ») qui ouvre « Changer de nom » et « Se déconnecter ». Spécification : [docs/design/compte.md](docs/design/compte.md).

En local :

```
cp .dev.vars.example .dev.vars                                         # connexion de développement, sans Strava
npx wrangler d1 migrations apply ma-moulinette-logs --local -c wrangler.app.toml
npm run dev:api    # Worker : comptes et salle, sur http://localhost:8787
npm run dev        # page sur http://localhost:5173, qui relaie /api/auth, /api/sync, /api/strava et /api/world vers le Worker
npm run bots -- --count 5 --watch --url ws://localhost:5173/api/world/ws   # 5 robots qui roulent
```

En ligne : les migrations D1 (`worker/migrations/`) sont appliquées **par la CI** (`.github/workflows/migrations.yml`) à chaque poussée : base de production sur `main`, base des aperçus sur toutes les branches ; le même SQL est d'abord essayé sur une base vierge par `ci.yml`. Il faut les secrets de dépôt `CLOUDFLARE_API_TOKEN` (le droit « D1 : modifier » suffit) et `CLOUDFLARE_ACCOUNT_ID`. Le Worker lui-même est déployé en production **une fois par jour, à 2 h heure de Montréal**, avec la dernière version de `main` (`.github/workflows/deploy-production.yml`, ou à la main avec « Run workflow ») : les migrations, appliquées dès la poussée, passent donc toujours avant le code neuf. **Règle : migrations additives d'abord** (créer une table, ajouter une colonne), le code qui s'en sert ensuite ; ne jamais renommer ni supprimer dans la même version que le code qui s'en passe. À la main si besoin : `npx wrangler d1 migrations apply ma-moulinette-logs --remote -c wrangler.app.toml`. Les secrets du Worker (`STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`, `npx wrangler secret put … -c wrangler.app.toml`) se posent une fois. Dans les réglages de l'application Strava, « Authorization Callback Domain » doit être le domaine de l'application. L'application Strava est limitée à 10 athlètes ; au-delà, il faut une revue de Strava.


**Déploiement.** Production : le workflow `deploy-production.yml` (2 h à Montréal, été comme hiver) construit `main` et lance `wrangler deploy -c wrangler.app.toml`. Aperçus : chaque branche, donc chaque pull request, est construite par Cloudflare (Workers Builds, `npx wrangler preview`) sur le serveur d'aperçu, avec sa base D1 à part. Réglage à faire une fois dans le tableau de bord Cloudflare (Workers > ma-moulinette-ride > Settings > Build) : **Deploy command** = `npx wrangler versions upload` (la version de `main` est construite et gardée, mais plus mise en ligne à chaque poussée), **Enable Preview Builds** coché, **Non-production branch deploy command** = `npx wrangler preview`. À la fusion d'une pull request, `apercus-menage.yml` supprime l'aperçu de sa branche : chacun garde un espace Durable Object, et le plan gratuit en permet 100 par compte.

Gestion d'intérêt : au-delà de 33 coureurs, chacun ne reçoit que ses 32 voisins les plus proches (20 kbit/s par client quelle que soit la salle) ; mesures avec `npm run load`, décisions et limites dans [docs/design/salle.md](docs/design/salle.md).

Vérifié : tests unitaires (dont deux clients reliés par une salle, sans réseau), et `wrangler dev` avec un vrai Durable Object : robots connectés directement et à travers Vite, refus lisibles sans session et pour une mauvaise version. Validé en ligne : la vraie connexion Strava. Déployé le 17 novembre 2026, aujourd’hui sur https://mamoulinette.com (migration `0003` appliquée à la base de production). Les autres coureurs sont dessinés dans la vue 3D, avec un encart des 7 coureurs devant et 3 derrière ; pas encore essayé avec deux vrais comptes en ligne en même temps, ni sur un vrai GPU.

### Hors ligne et cache

Au garage, le réseau est souvent faible : l'application se lance depuis le navigateur sans attendre le réseau, et roule hors ligne (sans compte ni envoi à Strava, qui passent par `/api/`).

- **Service worker** (build de production seulement) : `dist/sw.js` est généré au build avec la liste des fichiers de la version (page, JS, CSS, polices woff2, modèles 3D, icônes : ~1 Mio compressé). Tout est téléchargé à la première visite ; ensuite la page et les fichiers viennent du cache. Gabarit et règles : [`tools/offline/sw.js`](tools/offline/sw.js) ; génération : [`tools/offline/service-worker.ts`](tools/offline/service-worker.ts).
- **Mise à jour** : le navigateur revérifie `sw.js` à chaque lancement. Une nouvelle version s'installe en arrière-plan et prend le relais au lancement suivant, une fois l'application fermée : une page ouverte garde tous les fichiers de sa version, même ceux qu'elle charge plus tard. Sur iPhone, l'application installée peut rester en mémoire : la nouvelle version arrive alors après l'avoir fermée depuis le sélecteur d'apps.
- **Cache HTTP** : tout ce qui est sous `/assets/` porte une empreinte dans son nom (y compris `avatar.glb`, `bike.glb` et le portrait de repli, importés depuis `src/assets/`), et [`public/_headers`](public/_headers) le garde un an (`immutable`).

### En-têtes de sécurité

[`public/_headers`](public/_headers) pose sur les fichiers du site (pas sur les réponses `/api/*`) `nosniff`, `Referrer-Policy`, HSTS, `X-Frame-Options: DENY` et `frame-ancestors 'none'`. La CSP complète est **en observation** (`Content-Security-Policy-Report-Only`) : elle ne bloque rien, et ce qu'elle refuserait part dans les journaux d'erreurs ci-dessous ([`csp-violations.ts`](src/infra/telemetry/csp-violations.ts)). Pour l'appliquer, renommer l'en-tête quand ces rapports restent vides. Elle contient les empreintes des scripts en ligne d'`index.html` et d'`offline.html` : [`tools/headers/headers.test.ts`](tools/headers/headers.test.ts) dit quand les recalculer.

### Langues

Le français est la langue source : tout texte que le cycliste lit passe par `tr` ou `trn` ([`src/shared/i18n/tr.ts`](src/shared/i18n/tr.ts)), avec sa traduction dans `src/shared/i18n/en.json` ; `tools/i18n/complete.test.ts` échoue s'il en manque une. **Aucune autre langue n'est encore publiée** (`PUBLISHED` dans [`lang.ts`](src/shared/i18n/lang.ts)) : l'anglais sortira d'abord, puis l'allemand et l'espagnol, dont les dictionnaires et les pages sont déjà préparés. Hors français, la page annonce sa langue par le cookie `mm_lang` et le Worker répond dans cette langue (anglais seulement pour l'instant, [`worker/language.ts`](worker/language.ts)). Pour essayer une langue non publiée : `MM_LANGUES=en npm run build` (ou `de`, `es`). Une fiche par langue : [docs/langues/](docs/langues/README.md).

### Journaux d'erreurs à distance

`src/infra/telemetry/` : tout ce que la page écrit dans son journal (connexion au trainer, reconnexions, échecs de commande, erreurs non gérées du navigateur) est gardé en mémoire (300 dernières lignes). Dès qu'une ligne ressemble à une erreur, la page envoie le tampon au récepteur, 5 s plus tard pour y embarquer les essais de reconnexion qui suivent, avec le contexte (navigateur, trainer, état de connexion, capacités). Chaque ligne n'est envoyée qu'une fois ; au plus un envoi toutes les 30 s et vingt par session. Hors ligne, l'envoi repart au retour du réseau ou à la fermeture de la page. Les envois ne font jamais d'erreur visible et ne sont jamais journalisés eux-mêmes. Ne comptent pas comme erreurs, bien que leurs mots y ressemblent : une coupure du multijoueur page masquée, un verrou d'écran refusé, le déverrouillage Wahoo ou le démarrage FTMS refusés (sans effet). En attendant un capteur éteint, seul un essai raté sur vingt est noté, et après environ cinq minutes les essais passent à un toutes les 30 s (là où le navigateur ne sait pas signaler son retour). « Reconnexion au lancement non proposée par ce navigateur » ne part qu'une fois par appareil.

- **En développement** : rien à configurer. `npm run dev` reçoit les rapports dans `.logs/reports.jsonl` (ignoré par git).
- **À distance** : héberger `tools/log-server.ts` sur une machine joignable (VPS, Raspberry Pi derrière un tunnel…) :

  ```
  LOG_READ_TOKEN=<long et aléatoire> LOG_INGEST_TOKEN=<autre> npm run logs:serve
  ```

  puis construire l'application avec `VITE_LOG_ENDPOINT=https://hôte/api/logs/ingest` et `VITE_LOG_TOKEN=<LOG_INGEST_TOKEN>`. Sans `VITE_LOG_ENDPOINT`, un build de production n'envoie rien. Le jeton d'envoi est visible dans le code de la page : il écarte le bruit, il ne protège pas un secret. Seul `LOG_READ_TOKEN` donne accès aux rapports, il ne va jamais dans l'application. Restreindre `LOG_ALLOWED_ORIGIN` au domaine de l'application.
- **Relire** : `curl -H "Authorization: Bearer $LOG_READ_TOKEN" "https://hôte/api/logs/reports?limit=20&since=<ms>"` (JSON, du plus ancien au plus récent).

#### Zwift Cog

Les pannes des vitesses virtuelles ne lèvent aucune erreur : `src/app/cog-diagnostics.ts` les signale. En erreur : changement de vitesse sans pente envoyée en 5 s, trainer qui ne simule pas de pente, protocole Zwift imposé mais inutilisable, manette sans réponse, muette 60 s ou coupée 3 fois en 5 min. Un message inconnu de la manette est noté en information et part avec le rapport `zwift-click`. Sans erreur, un rapport part aussi : `cog` (bilan après 1 min de vitesses puis à la fin de la sortie), `zwift-click` (30 s après la connexion de la manette), `click-not-chosen` (sélecteur fermé sans choix). Les lignes commencent par « Cog : » ou « Zwift », et le contexte porte `cog`. Pour relire : `SELECT received_at, body FROM reports WHERE body LIKE '%Cog :%' ORDER BY id DESC`.

#### Fiche du trainer (hors erreur)

Les rapports ci-dessus ne partent qu'en cas d'erreur : un essai réussi ne laisse aucune trace. Pour savoir quels trainers l'application a vus, la page envoie aussi, **sans erreur**, la fiche du trainer connecté à `…/api/logs/device` (même adresse que `ingest`, même jeton d'envoi) : famille reconnue, fabricant, modèle, firmware, matériel, protocole de pilotage retenu, services Bluetooth. On suppose un trainer par utilisateur : le récepteur garde **une seule fiche par installation**, créée au premier appairage et **remplacée si le trainer change** (autre appareil, firmware mis à jour, autre protocole choisi). L'application n'envoie qu'à la première connexion et quand l'empreinte de la fiche change ; un envoi raté repart à la connexion suivante.

- **Identifiant d'installation** : tiré au hasard au premier envoi et gardé dans le navigateur (`mm.install`). Ni compte, ni nom, ni adresse Bluetooth, ni nom d'appareil (il contient un fragment de numéro de série). Effacer les données du site crée une nouvelle fiche.
- **Stockage** : table D1 `trainers` (migration `0005`, appliquée par la CI comme les autres : `.github/workflows/migrations.yml`), jamais purgée ; en dev et avec `logs:serve`, `.logs/trainers.json`.
- **Relire** : `curl -H "Authorization: Bearer $LOG_READ_TOKEN" "https://hôte/api/logs/devices?limit=100"` (fiches, `firstSeen`, `updatedAt`, `changes`). Ou, en D1 : `SELECT profile, manufacturer, model, firmware, protocol, updated_at FROM trainers`.
- `VITE_LOG_ENDPOINT` doit finir par `/ingest` : l'adresse de la fiche en est déduite.
- En production, `.github/workflows/deploy-production.yml` donne l'adresse au build et lit le jeton dans le secret GitHub `VITE_LOG_TOKEN` (`gh secret set VITE_LOG_TOKEN`) ; sans lui, le déploiement s'arrête.

#### Fluidité de la vue 3D (hors erreur)

Une lenteur ne lève aucune erreur : la page envoie donc aussi, **sans erreur**, un résumé de fluidité à `…/api/logs/perf` (même adresse que `ingest`, même jeton d'envoi, même identifiant d'installation `mm.install` que la fiche du trainer). `src/infra/telemetry/perf.ts` agrège les mesures de la vue (toutes les 500 ms) en **une fenêtre de cinq minutes au plus, un seul parcours** ; la fenêtre se clôt aussi quand le parcours, la qualité ou le décor de Noël change, quand l'écran est masqué (trou de plus de 5 s) ou à la fermeture de la page. Les 10 premières secondes (compilation des shaders) et les fenêtres de moins de 15 s ne sont pas comptées.

- **Contenu** : appareil (navigateur, cœurs, mémoire arrondie, taille et densité d'écran), GPU de la vue (`perf.gpu` : fabricant, architecture, modèle quand le navigateur le donne ; sur un portable à deux GPU, il dit si la vue tourne sur l'intégré), parcours, qualité, moteur (WebGPU ou WebGL2), durée, médiane des images et du 95e centile (et le pire), plus longue image, part du temps sous 25 images par seconde, appels de dessin, triangles, résolution dynamique (début, min, max, fin, nombre de changements), et les trois pires endroits à 100 m près. Jamais d'image par image, jamais de nom ni de compte.
- **Stockage** : table D1 `ride_perf` (migration `0018`), purgée au bout de 90 jours par le cron de nuit ; en dev et avec `logs:serve`, `.logs/perf.jsonl`.
- **Relire** : `curl -H "Authorization: Bearer $LOG_READ_TOKEN" "https://hôte/api/logs/perfs?limit=100"`. Ou, en D1 : `SELECT datetime(received_at/1000,'unixepoch') t, course, backend, quality, christmas, frame_p95, frame_max, slow_share, res_min, res_changes, json_extract(body,'$.perf.gpu') gpu, substr(json_extract(body,'$.userAgent'),14,50) ua FROM ride_perf ORDER BY id DESC LIMIT 50`.
- Dit dans la page de confidentialité (`public/confidentialite.html`) : à garder à jour si le contenu change.

#### Récepteur gratuit sur Cloudflare (Workers + D1)

`worker/` rejoue le même récepteur (`src/infra/telemetry/receiver.ts`) dans un Worker, avec D1 pour stockage : pas de serveur à maintenir, HTTPS inclus, offre gratuite largement suffisante pour quelques rapports par session. D1 plutôt que KV : KV ne liste pas du plus récent au plus ancien, et un Worker gratuit ne fait qu'environ 50 appels par requête, ce qui limiterait la relecture. Les rapports de plus de 30 jours sont purgés chaque nuit.

```
npx wrangler login
npx wrangler d1 create ma-moulinette-logs          # copier database_id dans wrangler.toml
npx wrangler d1 migrations apply ma-moulinette-logs --remote
npx wrangler secret put INGEST_TOKEN        # jeton d'envoi, le même que VITE_LOG_TOKEN
npx wrangler secret put READ_TOKEN          # jeton de lecture, jamais dans l'application
npx wrangler deploy                         # affiche https://ma-moulinette-logs.<compte>.workers.dev
```

Puis `VITE_LOG_ENDPOINT=https://ma-moulinette-logs.<compte>.workers.dev/api/logs/ingest` au build de l'application, et `ALLOWED_ORIGIN` de `wrangler.toml` au domaine de l'application. La relecture par `curl` est la même que ci-dessus. Le jeton d'envoi étant public, une règle de limitation de débit (Cloudflare, tableau de bord > Sécurité > WAF) protège le quota gratuit d'un envoi massif. Déployé : la production envoie ses rapports à `https://ma-moulinette-logs.moulinette-ride.workers.dev` (adresse donnée au build par `deploy-production.yml`). Vérifié aussi en local avec `wrangler dev` (D1 simulé) et par tests.

Le récepteur (`receiver.ts`) reste un gestionnaire `Request` vers `Response` indépendant de Node et de Cloudflare : un autre `LogStore` suffit pour l'héberger ailleurs. Les rapports contiennent le nom de l'appareil Bluetooth et le navigateur, pas de position ni de compte ; le rapport est lisible par quiconque détient le jeton de lecture. Vérifié : tests unitaires, serveur autonome et serveur de dev avec `curl`. Non vérifié : un envoi réel depuis la page avec un vrai trainer.

## Coquille iOS (iPad, iPhone)

Safari n'a pas Web Bluetooth : `ios/` est une coquille Capacitor dont le Bluetooth passe par le plugin natif (`src/infra/sensors/ble/native-bluetooth.ts`). La coquille charge l'application depuis le serveur (`server.url` de `capacitor.config.ts`), pour que `/api/...`, le cookie de session et le WebSocket gardent l'origine du Worker. Autre serveur : `CAP_SERVER_URL=https://… npm run ios:sync`.

```
npm run ios:sync   # build, cap sync, puis tools/ios/sync.mjs ; sur un Mac : npm run ios:open, signer, lancer sur l'appareil
```

- **Bluetooth** : un seul balayage, partagé entre les appareils qui attendent leur signal et le sélecteur (le plugin n'en a qu'un). Le sélecteur est celui de l'application (`src/ui/devices/device-chooser.ts`), trié avec les règles de Chrome : un trainer annoncé par son seul nom y apparaît, KICKR CLIMB et HEADWIND n'y apparaissent pas.
- **Plugin de l'application** (`ios/App/App/MoulinettePlugin.swift`, enregistré par `MainViewController.swift`) : écran gardé allumé pendant la sortie, et connexion Strava dans une session d'authentification système (Google refuse les WebView intégrées). Le retour `moulinette://auth?ticket=…` porte un ticket à usage unique, valable 2 minutes, que la page échange contre sa session (`POST /api/auth/redeem`).
- **Hors ligne** : `WKAppBoundDomains` (Info.plist) donne le service worker à la WKWebView ; au tout premier lancement sans réseau, la page embarquée `offline.html` attend le retour du réseau. `tools/ios/sync.mjs` accorde ces deux réglages à l'adresse du serveur.
- **iPad** : paysage seulement, sans écran partagé (`UIRequiresFullScreen`). Dans Safari sur iPad, une fenêtre partagée demande d'élargir la fenêtre plutôt que de tourner l'appareil.

**Sans Mac** : le workflow [`iOS`](.github/workflows/ios.yml) compile la coquille sur une machine macOS (sans signature), la lance sur un iPhone et un iPad simulés et publie une capture de chacun (artefact `captures-ios`). Il part sur les pull requests qui touchent la coquille, ou à la demande (« Run workflow »). Le simulateur n'a pas de Bluetooth.

**TestFlight** : le workflow [`TestFlight`](.github/workflows/testflight.yml) archive, signe et envoie la coquille (« Run workflow » sur `main`). À faire une fois :

1. developer.apple.com, « Identifiers » : un App ID explicite `app.moulinette.ride`.
2. App Store Connect, « Apps » : créer l'app iOS « Ma Moulinette » avec cet identifiant.
3. App Store Connect, « Utilisateurs et accès », « Intégrations » : une clé d'API au rôle **Admin** ; le fichier `.p8` ne se télécharge qu'une fois.
4. GitHub, réglages du dépôt, « Secrets and variables », « Actions » : `APPSTORE_KEY_ID`, `APPSTORE_ISSUER_ID`, `APPSTORE_KEY_P8` (tout le contenu du fichier) et `APPLE_TEAM_ID` (developer.apple.com, « Membership »).

Puis App Store Connect, « TestFlight » : un groupe de testeurs internes avec ton compte, et l'app TestFlight sur l'iPhone ou l'iPad. Pas encore essayé avec un vrai compte.

Vérifié ici : tests du pont, du sélecteur, du ticket et de l'écran allumé ; rendu simulé dans Chromium. Pas encore vérifié : la compilation Xcode et un vrai iPad (voir [l'audit iPad](docs/audit/2026-11-17/ipad.md) et [son suivi](docs/audit/2026-11-17/ipad-suivi.md)).
