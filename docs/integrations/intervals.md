# Intégration intervals.icu

Reprise le 25 novembre 2026 : intervals.icu avait été abandonné le 12 novembre (dépôt de sorties seul, relais local) ; il revient avec les trois mêmes gestes que Final Surge, TrainingPeaks et Garmin, sur le Worker de l'application.

| Geste | Comment |
|---|---|
| **Importer les séances planifiées** | Comme Final Surge et TrainingPeaks : les séances vélo d'aujourd'hui à J+13, resynchronisées au démarrage, au retour au premier plan et au retour du réseau (`ProviderAutoSync`), sans doublon (identifiant stable `icu-…`, `source.provider = 'intervals'`). |
| **Envoyer une séance** | « Envoyer à intervals.icu » dans l'éditeur : la séance est écrite dans le texte d'intervals.icu (`- 10m 55%`, `3x` + étapes) et placée au calendrier au jour choisi (jour obligatoire). |
| **Envoyer une sortie** | Bouton « Envoyer à intervals.icu » du menu Enregistrement de la sortie : le FIT part au Worker, qui le dépose (`POST /athlete/0/activities`). Un fichier déjà reçu (même `external_id`) répond « déjà reçue », pas une erreur. |

**Pas d'import des sorties passées** : ni Final Surge ni TrainingPeaks ne le font ici, et le récapitulatif de fin de sortie (envoi Strava automatique) n'envoie pas à intervals.icu : seul le bouton du menu Enregistrement le fait.

## Connexion et sécurité

- **Clé d'API personnelle**, pas de mot de passe ni d'OAuth : le cycliste la copie depuis intervals.icu (Paramètres → Développeur → Clé d'API) dans la fenêtre du menu du compte. Elle se révoque d'un clic chez intervals.icu.
- Le navigateur n'envoie la clé qu'à `POST /api/integrations/intervals/connect`. Le Worker l'essaie chez intervals.icu (`GET /athlete/0`) **avant** de rien garder ; clé refusée = rien d'écrit.
- Chiffrement AES-GCM (`src/server/credential-vault.ts`) avant D1 (`user_intervals`, migration `0010`). Clé maître : secret du Worker `INTERVALS_ENCRYPTION_KEY`, 32 caractères au moins, jamais dans D1 ni dans le navigateur. La clé d'API ne revient jamais au navigateur ni aux journaux.

```sh
npx wrangler secret put INTERVALS_ENCRYPTION_KEY -c wrangler.app.toml
```

Sans ce secret, `status` répond `{ configured: false }` : la ligne du menu et le bouton d'envoi de la sortie restent cachés ; les autres routes répondent 503.

## API intervals.icu utilisée

Authentification : `Authorization: Basic base64("API_KEY:" + clé)`. L'athlète `0` désigne le propriétaire de la clé.

- `GET /api/v1/athlete/0` : vérification de la clé, nom affiché.
- `GET /api/v1/athlete/0/events?oldest&newest&category=WORKOUT` : séances du calendrier, avec `workout_doc` (étapes analysées par intervals.icu).
- `POST /api/v1/athlete/0/events` : `{ category: 'WORKOUT', type: 'Ride', start_date_local, name, description }`, la description étant le texte de la séance.
- `POST /api/v1/athlete/0/activities?name&external_id` : fichier FIT en multipart (champ `file`). Réponse validée sur un vrai compte en octobre : `{ id, activities: [{ id }] }`, 201 si créé, 200 si doublon.

**Ce qui n'a pas été essayé sur un vrai compte** : la lecture de `workout_doc` et la création d'un évènement `WORKOUT` (formes d'après la documentation et les échanges du forum, tests construits à la main) ; seul le dépôt de fichier l'a été. À valider en connectant un vrai compte : une séance importée doit durer exactement ce que dit intervals.icu, et une séance envoyée doit s'y afficher avec ses paliers.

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

Sous `/api/integrations/intervals/` : `GET status` → `{ configured, connected }`, `POST connect` (`{ apiKey }`), `POST disconnect`, `POST workouts` (fenêtre de 14 jours), `POST send` (`{ workout, date }`), `POST upload` (corps FIT, `?name&externalId`, 10 Mo au plus). Les mutations exigent la session et l'en-tête anti-CSRF. Erreurs : `intervals_authentication_failed` (401, clé à recopier), `intervals_rate_limited` (429), `intervals_rejected` (422), `intervals_unavailable` (502), `not_connected` (409).

## Tests

`src/domain/workout/intervals.test.ts`, `src/infra/integrations/intervals/__tests__/mapper.test.ts`, `src/server/intervals.test.ts` (faux site intervals.icu dans `src/server/testing/intervals-fakes.ts`), `src/app/intervals-import.test.ts`, `src/app/intervals-send.test.ts`, `src/app/ride-export.test.ts` (envoi de la sortie) ; bout en bout : `npm run e2e -- intervals --profile all`.
