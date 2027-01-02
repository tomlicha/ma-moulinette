# Intégration Nolio

Codée le 29 novembre 2026 d'après l'[API v2](https://www.nolio.io/api/v2/docs/) (schéma : `https://www.nolio.io/api/v2/openapi.json`). **Jamais essayée sur un vrai compte** : les identifiants sont posés en production (voir « Avant la mise en production » ; la [demande d'accès](nolio-demande.md) garde la démarche). La v1 (wiki GitHub `NolioApp`) s'arrête le 30 juin 2027 et n'est pas utilisée.

| Geste | Comment |
|---|---|
| **Importer les séances planifiées** | Les séances vélo structurées d'aujourd'hui à J+13, resynchronisées au démarrage, au retour au premier plan et au retour du réseau, sans doublon (identifiant stable `nolio-…`, `source.provider = 'nolio'`). |
| **Envoyer une séance** | « Envoyer à Nolio » dans l'éditeur : la séance est placée au calendrier au jour choisi. |
| **Envoyer une sortie** | Le récapitulatif de fin de sortie l'envoie avec les autres destinations reliées ; le menu Enregistrement a aussi son bouton « Envoyer à Nolio ». |

Tant que le serveur n'a pas les trois réglages ci-dessous, `status` répond `{ configured: false }` : ligne du menu et boutons restent cachés.

```sh
# Les trois sont en production (3 décembre 2026) ; l'identifiant public de l'application est dans [vars] de wrangler.app.toml (NOLIO_CLIENT_ID)
npx wrangler secret put NOLIO_CLIENT_SECRET -c wrangler.app.toml
npx wrangler secret put NOLIO_ENCRYPTION_KEY -c wrangler.app.toml   # 32 caractères au moins
```

Adresse de retour à déclarer : `https://mamoulinette.com/api/integrations/nolio/callback`.

L'entrée « Nouveautés » est `src/domain/whatsnew/catalog/2026-12-04-nolio.ts` : la redater si la fusion tarde.

## Connexion et données

- OAuth 2.0, code d'autorisation avec état et PKCE (S256) ; échange et rafraîchissement sur `POST https://www.nolio.io/api/token/` avec le secret. Jeton d'accès de 24 h, renouvelé avant son expiration ou après un 401.
- Les pages de Nolio envoient `Cross-Origin-Opener-Policy: same-origin` : la fenêtre d'autorisation perd `window.opener`. Sa page de retour passe alors par le canal `mm-oauth` (`BroadcastChannel`), attend l'accusé de l'application et se ferme.
- Droits à cocher sur l'application chez Nolio : `planned:read`, `planned:write`, `real:write`. Rien d'autre.
- Jetons chiffrés AES-GCM avant D1 (`user_nolio`, migration `0011`), jamais renvoyés au navigateur. Les identifiants des sorties déjà déposées sont gardés (`nolio_uploads`) : Nolio n'écarte pas les doublons.
- **Suppression du compte** Ma Moulinette (« Mes données ») : l'accès est retiré chez Nolio avec les autres services reliés.
- **Suppression** (conditions de l'API, article 7) : la déconnexion efface les jetons, les identifiants de sorties et les séances importées de la bibliothèque (donc du compte, par la synchronisation). Un accès retiré chez Nolio efface les jetons au premier refus, et les séances à la synchronisation suivante de l'application.

**Retrait d'accès chez Nolio** : leur notification `access.ended` (`POST /api/integrations/nolio/webhook`, signée HMAC-SHA256, refusée au-delà de 5 minutes) efface côté serveur les jetons, les références de sorties et les séances importées du compte, même si le cycliste n'ouvre plus l'application. L'identifiant Nolio (`/api/v2/me/`) est retenu à la connexion (migration `0012`) ; sans lui, la connexion est abandonnée.

## Notifications : déclarées une fois

Faites le 9 décembre 2026 (`NOLIO_WEBHOOK_SECRET` en production). Pour les redéclarer (adresse ou secret à changer), avec un jeton personnel de l'application (PAT, `nolio_sk_…`, pas le secret client), à coller à l'invite :

```powershell
$env:NOLIO_PAT = Read-Host 'PAT Nolio'; node tools/nolio/webhook.mjs
```

Le script déclare l'adresse pour le seul événement `access.ended` et pose `NOLIO_WEBHOOK_SECRET` sur Cloudflare sans l'afficher. Sans ce secret, la route répond 503. Nolio coupe les envois après 20 notifications perdues, et ne rejoue pas celles émises pendant la coupure : `GET /api/v2/app/users/` donne alors la liste des cyclistes encore reliés, à comparer à la table `user_nolio`.

## Avant la mise en production

- Fait : politique de confidentialité (`public/confidentialite.html`, liens dans « Mes données »), effacement au retrait d'accès.
- Fait : `NOLIO_CLIENT_ID`, `NOLIO_CLIENT_SECRET` et `NOLIO_ENCRYPTION_KEY` en production.
- Fait : notifications `access.ended` déclarées.
- Reste : essayer sur un vrai compte ; vérifier dans les réglages Nolio que l'application est en production (en mode développement, 5 comptes reliés au plus).

## À vérifier sur un vrai compte

Le schéma ne dit pas tout ; ces points sont des hypothèses, testées contre un faux Nolio :

- `percent: 95` veut dire 95 % de la FTP, et la clé de la métrique est bien `FTP` ;
- les `slug` des sports à vélo (`velo-…`, `cyclisme-…`, `vtt`, `home-trainer`) et le refus `fields.sport` d'un sport désactivé ;
- `expires_in`, `scope` et le renouvellement du jeton de rafraîchissement ;
- `POST /api/deauthorize/` (route de la v1) pour une application v2 ;
- la forme des cibles de zone (le champ `resolved` n'est pas décrit : on prend les milieux de zones usuels) ;
- une sortie déposée (202, mise en file) apparaît bien dans le carnet, avec son titre.

## Conversion

**Import** (`src/infra/integrations/nolio/mapper.ts`)
- Sports à vélo seulement, séances à contenu structuré, avec au moins une étape chronométrée à cible de puissance.
- `repeat` déplié (50 au plus par groupe, 2 000 étapes), `skip_last` respecté.
- % de FTP et watts ; une plage devient une bande de consigne (milieu en mode ERG), `ramp_up` et `ramp_down` des rampes.
- Zone : milieu des zones usuelles, avec un avertissement. Fréquence cardiaque, ressenti, allure : palier libre, avec avertissement. Renforcement et circuits ignorés. Étape en distance ignorée avec avertissement.
- Seule la première partie d'une séance en plusieurs parties est lue (c'est ce que la liste de Nolio rend).

**Envoi** (`src/domain/workout/nolio.ts`)
- Les motifs de 1 à 4 étapes répétés redeviennent des `repeat`.
- Cadence en seconde cible ; effort maximal et palier libre sans puissance ; messages non envoyés ; 300 étapes au plus.
- Sport : vélo virtuel, sinon home trainer, sinon route (le premier que le profil accepte).

## Routes

Sous `/api/integrations/nolio/` : `POST webhook` (appel de Nolio), `GET status`, `GET login`, `GET callback`, `POST disconnect`, `POST workouts` (fenêtre de 14 jours), `POST send` (`{ workout, date }`), `POST upload` (corps FIT, `?name&externalId`, 10 Mo au plus). Erreurs : `nolio_authentication_failed` (401), `nolio_rate_limited` (429), `nolio_rejected` (422), `nolio_unavailable` (502), `not_connected` (409).

API Nolio appelée : `GET /api/v2/sports/`, `GET /api/v2/planned/trainings/?date_from&date_to` puis `GET …/{id}/`, `POST /api/v2/planned/trainings/`, `POST /api/v2/real/trainings/import/` (FIT en base64).

## Tests

`src/domain/workout/nolio.test.ts`, `src/infra/integrations/nolio/__tests__/mapper.test.ts`, `src/server/nolio.test.ts`, `src/server/nolio-webhook.test.ts` (faux Nolio dans `src/server/testing/nolio-fakes.ts`), `src/app/nolio.test.ts`, `src/app/ride-export.test.ts` ; bout en bout : `npm run e2e -- nolio --profile all`.
