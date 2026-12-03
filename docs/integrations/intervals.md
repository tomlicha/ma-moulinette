# Intégration intervals.icu

Reprise le 25 novembre 2026 : intervals.icu avait été abandonné le 12 novembre (dépôt de sorties seul, relais local) ; il revient avec les trois mêmes gestes que Final Surge, TrainingPeaks et Garmin, sur le Worker de l'application.

| Geste | Comment |
|---|---|
| **Importer les séances planifiées** | Comme Final Surge et TrainingPeaks : les séances vélo d'aujourd'hui à J+13, resynchronisées au démarrage, au retour au premier plan et au retour du réseau (`ProviderAutoSync`), sans doublon (identifiant stable `icu-…`, `source.provider = 'intervals'`). |
| **Envoyer une séance** | « Envoyer à intervals.icu » dans l'éditeur : la séance est écrite dans le texte d'intervals.icu (`- 10m 55%`, `3x` + étapes) et placée au calendrier au jour choisi (jour obligatoire). |
| **Envoyer une sortie** | Bouton « Envoyer à intervals.icu » du menu Enregistrement de la sortie : le FIT part au Worker, qui le dépose (`POST /athlete/0/activities`). Un fichier déjà reçu (même `external_id`) répond « déjà reçue », pas une erreur. |

**Pas d'import des sorties passées** : ni Final Surge ni TrainingPeaks ne le font ici, et le récapitulatif de fin de sortie (envoi Strava automatique) n'envoie pas à intervals.icu : seul le bouton du menu Enregistrement le fait.

## Connexion et sécurité

Application OAuth approuvée le 26 novembre 2026 ([fil officiel](https://forum.intervals.icu/t/intervals-icu-oauth-support/2759)). Elle remplace la saisie d'une clé d'API personnelle.

- Le bouton ouvre `GET /api/integrations/intervals/login` dans une fenêtre : redirection vers `https://intervals.icu/oauth/authorize` avec `scope=CALENDAR:WRITE,ACTIVITY:WRITE,SETTINGS:READ` (virgules, sans espace ; `SETTINGS:READ`, qui lit les zones cardiaques, est facultatif), un état et un défi PKCE (S256), gardés dans un cookie `HttpOnly` limité aux routes intervals.icu.
- Retour sur `callback` : le Worker échange le code (`POST https://intervals.icu/api/oauth/token`, formulaire, dans les 2 minutes) avec le secret de l'application. Un accès à qui il manque une des deux autorisations est refusé et retiré. La page prévient la fenêtre d'origine (`intervals-connected` / `intervals-failed`) puis se ferme.
- Jeton **sans expiration annoncée ni jeton de rafraîchissement** ; une nouvelle autorisation remplace le précédent. Chiffré AES-GCM (`src/server/credential-vault.ts`) avant D1 (`user_intervals`, migration `0010`), jamais renvoyé au navigateur. Un 401 d'intervals.icu l'efface : le menu propose de reconnecter.
- Déconnexion : `DELETE /api/v1/disconnect-app`, puis effacement chez nous quoi qu'il réponde.
- **Comptes reliés par clé d'API** (avant le 26 novembre) : ils continuent de marcher jusqu'à leur déconnexion ; plus de nouvelle clé acceptée.

Adresse de retour déclarée chez intervals.icu : `https://ma-moulinette-ride.moulinette-ride.workers.dev/api/integrations/intervals/callback` (`http://localhost/*` est toujours accepté). Les aperçus de branche, à adresse variable, ne peuvent pas se connecter. Webhooks : aucun. Coquille native iOS : la fenêtre d'autorisation s'ouvrirait hors de l'application, sans la session ; relier le compte depuis le navigateur (le lien vit sur le serveur et vaut ensuite partout).

```sh
npx wrangler secret put INTERVALS_CLIENT_SECRET -c wrangler.app.toml
npx wrangler secret put INTERVALS_ENCRYPTION_KEY -c wrangler.app.toml   # 32 caractères au moins, seulement s'il n'existe pas déjà
```

L'identifiant de l'application (`INTERVALS_CLIENT_ID`, 2039, public) est dans `[vars]` de `wrangler.app.toml`. Sans lui et ces deux secrets, `status` répond `{ configured: false }` : la ligne du menu et le bouton d'envoi de la sortie restent cachés ; les autres routes répondent 503.

## API intervals.icu utilisée

Authentification : `Authorization: Bearer <jeton>` (anciens comptes : `Basic base64("API_KEY:" + clé)`). L'athlète `0` désigne le propriétaire du jeton.

- `GET /api/v1/athlete/0/sport-settings` : `types`, `hr_zones` (voir [zones-cardiaques.md](../design/zones-cardiaques.md)).
- `DELETE /api/v1/disconnect-app` : retrait de l'application du compte.
- `GET /api/v1/athlete/0/events?oldest&newest&category=WORKOUT` : séances du calendrier, avec `workout_doc` (étapes analysées par intervals.icu).
- `POST /api/v1/athlete/0/events` : `{ category: 'WORKOUT', type: 'Ride', start_date_local, name, description }`, la description étant le texte de la séance.
- `POST /api/v1/athlete/0/activities?name&external_id` : fichier FIT en multipart (champ `file`). Réponse validée sur un vrai compte en octobre : `{ id, activities: [{ id }] }`, 201 si créé, 200 si doublon.

**Ce qui n'a pas été essayé sur un vrai compte** : la connexion OAuth (faite d'après le fil officiel), la lecture de `workout_doc` et la création d'un évènement `WORKOUT` (formes d'après la documentation et les échanges du forum, tests construits à la main) ; seul le dépôt de fichier l'a été. À valider en connectant un vrai compte : une séance importée doit durer exactement ce que dit intervals.icu, et une séance envoyée doit s'y afficher avec ses paliers.

## Conversion

**Import (`src/infra/integrations/intervals/mapper.ts`)**
- Filtre : activité dont le type finit par `Ride` (Ride, VirtualRide, GravelRide…) **et** au moins une étape chronométrée avec une cible de puissance. Les autres sont écartées, avec la raison dans les diagnostics de la réponse.
- Répétitions dépliées (50 au plus par groupe, 2 000 étapes).
- `%ftp` → fraction de FTP ; `w` → watts (convertis en fraction avec la FTP de Ma Moulinette) ; zone (`Z2`) → milieu des zones par défaut d'intervals.icu (Z1 45 %, Z2 65 %, Z3 83 %, Z4 98 %, Z5 113 %, Z6 135 %, Z7 160 %), avec un avertissement.
- Plage sur échauffement, retour au calme ou rampe = rampe ; sur un palier = bande de consigne (milieu en mode ERG).
- Cadence conservée. Étape en distance : ignorée avec avertissement. Cible de fréquence cardiaque ou d'allure : palier libre, avec avertissement.

**Envoi (`src/domain/workout/intervals.ts`)**
- Les motifs de 1 à 4 étapes répétés d'affilée redeviennent `Nx` + étapes.
- Rampe : `ramp 50-75%` ; bande : `95-105%` ; watts : `250w` ; libre : `freeride` ; cadence : `90rpm` ou `85-95rpm`.
- Les pourcentages de FTP suivent la FTP réglée **chez intervals.icu**, pas celle de l'application : dit avant l'envoi. Les messages de séance ne partent pas ; un effort maximal part libre. Plus de 300 étapes : refusé.

## Routes Ma Moulinette

Sous `/api/integrations/intervals/` : `GET status` → `{ configured, connected }`, `GET login`, `GET callback`, `POST disconnect`, `POST workouts` (fenêtre de 14 jours), `POST zones`, `POST send` (`{ workout, date }`), `POST upload` (corps FIT, `?name&externalId`, 10 Mo au plus). Les mutations exigent la session et l'en-tête anti-CSRF. Erreurs : `intervals_authentication_failed` (401, compte à reconnecter), `intervals_rate_limited` (429), `intervals_rejected` (422), `intervals_unavailable` (502), `not_connected` (409).

## Tests

`src/domain/workout/intervals.test.ts`, `src/infra/integrations/intervals/__tests__/mapper.test.ts`, `src/server/intervals.test.ts` (faux site intervals.icu dans `src/server/testing/intervals-fakes.ts`), `src/app/intervals-import.test.ts`, `src/app/intervals-send.test.ts`, `src/app/ride-export.test.ts` (envoi de la sortie) ; bout en bout : `npm run e2e -- intervals --profile all`.
