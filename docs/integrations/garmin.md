# Intégration Garmin Connect : envoyer une séance au calendrier

Le cycliste relie son compte Garmin Connect depuis le menu du compte ; « Envoyer à Garmin », dans l'éditeur de séances, crée la séance chez Garmin et la place à un jour de son calendrier. Elle arrive sur sa montre ou son compteur à la prochaine synchronisation de Garmin Connect.

**Ce que cette intégration ne fait pas : envoyer une sortie terminée.** Garmin n'offre aucune voie à une application comme la nôtre pour créer une activité chez lui ; les sorties restent en export FIT, à importer à la main (voir [integrations.md](../integrations.md)). Ma Moulinette ne lit rien du compte Garmin du cycliste.

La documentation de l'API fournie par Garmin est confidentielle (contrat de licence) : elle n'est pas dans le dépôt, qui est public. Ce document décrit ce que **notre code** fait ; les adresses et les champs qu'il utilise sont dans `src/server/garmin.ts` et `src/domain/workout/garmin.ts`. La demande d'accès, elle, est dans [garmin-demande.md](garmin-demande.md).

## Mise en route

1. **Portail développeur Garmin** : déclarer l'application avec
   - adresse de retour OAuth : `<origine publique>/api/garmin/callback` ;
   - adresse des notifications (désinscription, changement de permissions) : `<origine publique>/api/garmin/webhook`.
   Garmin vérifie toute nouvelle adresse (délai de 24 à 48 h annoncé) : la déclarer avant la mise en ligne.
2. **Secrets du Worker** (`npx wrangler secret put <NOM> -c wrangler.app.toml`, saisis par toi, jamais collés dans une conversation ni un fichier) :
   - `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` : clé et secret de l'application ;
   - `GARMIN_ENCRYPTION_KEY` : 32 caractères au moins, qui chiffre les jetons de chaque utilisateur avant D1. `node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`.
3. **Base** : la migration `worker/migrations/0009_garmin.sql` (table `user_garmin`) s'applique à chaque poussée ([migrations.yml](../../.github/workflows/migrations.yml)).
4. **En local** : mêmes variables dans `.dev.vars` ([.dev.vars.example](../../.dev.vars.example)), `npm run dev:api`, et l'adresse de retour de `localhost` déclarée chez Garmin si le portail l'accepte.

Sans ces secrets, rien ne casse : le serveur répond « non configuré » et la ligne Garmin n'apparaît pas dans le menu du compte.

## Comment ça marche

| Pièce | Fichier | Rôle |
|---|---|---|
| Conversion | [`src/domain/workout/garmin.ts`](../../src/domain/workout/garmin.ts) | `Workout` → séance Garmin (vélo). Pure, testée |
| Serveur | [`src/server/garmin.ts`](../../src/server/garmin.ts) | Connexion OAuth 2.0 avec PKCE, jetons chiffrés, envoi, déconnexion, notifications. Routes sous `/api/garmin/` |
| Base | [`worker/garmin-store.ts`](../../worker/garmin-store.ts) | Jetons chiffrés, identifiant Garmin, permissions |
| Application | [`src/app/garmin-send.ts`](../../src/app/garmin-send.ts) | `GarminSender` : aperçu des réserves, envoi |
| Écrans | [`src/ui/account/garmin-dialog.ts`](../../src/ui/account/garmin-dialog.ts), [`src/ui/editor/garmin-send-dialog.ts`](../../src/ui/editor/garmin-send-dialog.ts) | Fenêtre du compte, fenêtre d'envoi de l'éditeur |

- **Connexion** : `GET /api/garmin/login` envoie le cycliste chez Garmin dans une fenêtre, avec un défi PKCE ; le vérificateur et l'état voyagent dans un cookie `HttpOnly` limité à `/api/garmin/`. Le retour (`callback`) échange le code **sur le Worker**, avec le secret de l'application (Garmin n'a pas de flux sans secret), range les jetons chiffrés, et la page prévient la fenêtre d'origine (`postMessage`) avant de se fermer.
- **Jetons** : renouvelés avant leur échéance, le nouveau jeton de renouvellement remplace l'ancien. Un jeton de renouvellement expiré ou refusé efface la connexion : le cycliste doit se reconnecter (`garmin_reconnect`).
- **Permissions** : le cycliste choisit chez Garmin ce qu'il autorise ; sans l'import de séances, l'envoi est refusé avant tout appel (`garmin_permission`) et la fenêtre propose de se reconnecter.
- **Déconnexion** : prévient Garmin (la licence l'exige), puis oublie les jetons quoi que Garmin réponde ; si Garmin n'a pas pu être prévenu, la fenêtre le dit.
- **Notifications de Garmin** (`POST /api/garmin/webhook`, sans session) : compte délié chez Garmin → connexion supprimée ; permissions modifiées → mises à jour. Elles ne portent que l'identifiant Garmin de l'utilisateur, d'où la colonne `garmin_user_id`. Aucune signature n'est documentée : on n'agit qu'avec un identifiant Garmin connu, et la pire conséquence d'une fausse notification est une reconnexion demandée.

## Conversion d'une séance

| Notre séance | Chez Garmin |
|---|---|
| Palier avec consigne en % de FTP | Plage de puissance en **watts** (consigne ± 3 %), calculée avec la FTP du cycliste au moment de l'envoi |
| Rampe | Suite de paliers d'au plus une minute (le format n'a pas de rampe) ; l'aperçu le dit |
| Bande de consigne (min–max) | Une plage telle quelle |
| Paires effort/récupération identiques | Une étape de répétition (garde une séance de nombreuses reprises sous la limite d'étapes) |
| Palier libre, effort maximal | Cible ouverte |
| Cadence | Cible secondaire de cadence |
| Messages affichés pendant la séance | Non envoyés ; l'aperçu le dit |
| Plus de 100 étapes, ou FTP inconnue pour une consigne en % | Refusé avant l'envoi, avec la raison |

## À valider avec un vrai compte Garmin

Aucun essai contre le vrai Garmin n'a eu lieu : tout ce qui précède est testé contre un Garmin simulé, d'après la documentation. Premier essai à faire, dans cet ordre :

1. **Échange du code** : le secret part dans le corps de la requête (comme le décrit le tableau des paramètres) ; si Garmin le veut en en-tête `Authorization: Basic`, c'est `tokenRequest` qui change.
2. **Adresse de création de séance** : la documentation en donne deux familles (`workoutportal` pour la création, `training-api` pour le reste). C'est peut-être une coquille ; si la création échoue, essayer l'autre.
3. **Consigne de puissance en watts** sans modificateur : si Garmin les lit comme un pourcentage de FTP ou refuse la plage, c'est `draft()` dans `garmin.ts` qui change (le modificateur `PERCENT` est documenté pour la puissance).
4. **Cible de cadence secondaire** acceptée avec une cible de puissance.
5. **Une séance avec répétitions** (20 × 30 s) apparaît dans Garmin Connect, puis sur une montre après synchronisation.
6. **Désinscription** : retirer l'accès depuis Garmin Connect fait arriver la notification et supprime la connexion chez nous.

## Obligations qui ne sont pas du code

- **Politique de confidentialité publiée** (aussi demandée par Strava) : en ligne ([`public/confidentialite.html`](../../public/confidentialite.html)), elle dit qu'aucune donnée ne sert à entraîner une intelligence artificielle. La licence Garmin exige une déclaration sur ce sujet ; son texte n'est pas dans le dépôt, la formulation reste à comparer.
- **Marque** : la pastille officielle de Garmin Connect (`public/garmin/`) est affichée telle quelle, jamais déformée ni recolorée, et le nom s'écrit « Garmin Connect™ » en entier. Si un jour on affiche des données Garmin (aujourd'hui aucune), il faudra l'attribution « Garmin [modèle] ».
- **Pas de partage** de la clé, du secret ni de la documentation : seuls les membres déclarés dans le portail y ont droit.
- **Palier Starter** : l'application s'affiche « non vérifiée » chez Garmin et le nombre de comptes reliés est plafonné.

## Tests

- Conversion : `npx vitest run src/domain/workout/garmin`
- Serveur (OAuth, jetons, envoi, notifications) : `npx vitest run src/server/garmin`
- Base : `npx vitest run worker/garmin-store`
- Envoi côté application : `npx vitest run src/app/garmin-send`
- Bout en bout, cinq appareils : `npm run e2e -- garmin --profile all`
