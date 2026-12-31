# Passage à mamoulinette.com

Statut : approuvé le 30 décembre 2026.

## Pourquoi

Être mieux trouvé et plus facile à partager : une adresse à soi, courte, au lieu de
`ma-moulinette-ride.moulinette-ride.workers.dev`.

## Buts

- L'application vit sur `https://mamoulinette.com`.
- L'ancienne adresse y renvoie automatiquement, y compris les visiteurs qui ont le mode hors ligne.
- Aucune intégration (Strava, intervals.icu, Nolio) ne cesse de fonctionner.

Hors sujet : nouvelles pages de contenu (sujet suivant), transfert des données du navigateur, renommage des
Workers, adresse du Worker des journaux, aperçus de branche (ils restent sur `workers.dev`).

À éviter : perdre une sortie en cours parce qu'une page se recharge de force ; une redirection qu'on ne peut plus annuler.

## Approches

| Approche | Pour | Contre |
|---|---|---|
| **A. Redirection simple** (retenue, sauf avis contraire) | peu de code, effet SEO rapide | ce qui n'est que dans le navigateur est perdu |
| B. Redirection avec transfert des données | rien n'est perdu | page de passage à écrire et tester sur cinq profils |
| C. Deux adresses en parallèle | aucune coupure | gain SEO retardé |

## Étapes

### 0. Achat (Tom)

Acheter `mamoulinette.com` chez Cloudflare Registrar (11,17 $ US par an au 30 décembre 2026).

### 1. Le domaine répond, rien d'autre ne change

- `wrangler.app.toml` : `mamoulinette.com` et `www.mamoulinette.com` en domaines personnalisés ; `workers_dev` reste actif.
- `www` renvoie vers le domaine sans `www`.
- Le jeton de déploiement devra peut-être recevoir des droits sur la zone (à vérifier ; sinon, ajout à la main).
- Déclarer les nouvelles adresses de retour chez intervals.icu et Nolio si elles en acceptent plusieurs, sinon à l'étape 2.
- La connexion Strava ne marche pas encore sur le nouveau domaine : ne pas l'annoncer comme disponible.
- Une entrée « Nouveautés » prévient du déménagement à venir, tant que les cyclistes sont sur l'ancienne adresse
  (sur la nouvelle, un nouveau venu ne voit pas la carte).

Avant l'étape 2 : si l'application iOS est installée chez des testeurs, leur livrer une version qui pointe vers
`mamoulinette.com` (`capacitor.config.ts`, `Info.plist` via `tools/ios/sync.mjs`). Sinon la redirection les sort vers Safari.

### 2. Bascule (un même jour, déploiement lancé à la main)

Strava n'accepte qu'un domaine de retour : le changer chez Strava au moment du déploiement.

Dans le Worker, pour le seul hôte exact de l'ancienne adresse :

- toute page est redirigée vers la même adresse (chemin et paramètres) sur `mamoulinette.com` ;
- restent servis sur place : `/api/*` (webhooks, retours de connexion), `/assets/*` (pages encore en cache), le
  fichier de vérification Search Console ;
- `/sw.js` renvoie un script de départ : il vide les caches de l'application et se désinscrit. Pas de
  `skipWaiting` de lui-même ni de rechargement forcé : il prend la main à la fermeture des onglets, ou par le bouton
  « Mettre à jour ». La visite suivante est alors redirigée ;
- `run_worker_first` couvre toutes les adresses, sinon les pages échappent au Worker.

Redirection en 302 pendant 48 h, puis en 301 : un 301 reste en mémoire dans les navigateurs.

Dans le même changement : `SITE_URL` (`deploy-production.yml`, `src/domain/course/activity-description.ts`),
`robots.txt`, `sitemap.xml`, `llms.txt`.

### 3. Google (Tom, avec mode d'emploi)

Search Console : déclarer les deux adresses, envoyer le nouveau sitemap, utiliser « Changement d'adresse ».
Garder la redirection au moins un an.

## Ce que les cyclistes verront

- Rester connecté en passant par l'ancienne adresse (ajout demandé après la bascule : le serveur emporte la session
  par un ticket à usage unique) ; sinon, se reconnecter une fois. Les données synchronisées de leur compte restent.
- Perdus : réglages et tout ce qui n'est que dans le navigateur, dont une sortie pas encore envoyée.
- Réinstaller l'application ajoutée à l'écran d'accueil.

## Vérifications

- Tests du Worker : redirection, exceptions, `www`, aperçus jamais redirigés.
- Un navigateur avec l'ancienne version hors ligne arrive bien sur le nouveau domaine.
- Scénarios e2e sur les cinq profils (CI).
- Après la bascule : connexion Strava, envoi d'une sortie, intervals.icu, Nolio, webhooks.

## Laissé à la réalisation

Découpage du code dans `worker/`, texte de l'entrée « Nouveautés ».
