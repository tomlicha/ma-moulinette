# Intégration TrainingPeaks (provisoire)

Même mécanisme que [Final Surge](final-surge.md), en attendant l'API partenaire de TrainingPeaks (fermée aux nouveaux partenaires depuis le 12 novembre 2026 ; usage personnel refusé). Depuis le menu du compte, « Connecter TrainingPeaks » ouvre un dialogue nom d'utilisateur + mot de passe (leur formulaire demande un nom d'utilisateur, 50 caractères au plus, pas une adresse courriel). Dès que la connexion réussit, les séances **vélo structurées** d'aujourd'hui à J+13 sont importées ; la même fenêtre est resynchronisée au démarrage, au retour au premier plan et au retour du réseau (`ProviderAutoSync`).

**Expérimental et non officiel.** TrainingPeaks ne publie rien de ce qui suit. **Statut au 24 novembre 2026 : le parcours complet (connexion, jeton, athlète, lecture des séances, conversion) a été exécuté avec un vrai compte** par `tools/probe/trainingpeaks.ts` ; sur 6 séances vélo structurées, la durée convertie égale celle que TrainingPeaks a planifiée, à la seconde près. Reste à l'essayer dans l'application, bout à bout, et à regarder les cas non rencontrés (voir la fin).

## Architecture et sécurité

Identique à Final Surge, avec son propre secret et sa propre table :

- Le navigateur n'envoie l'identifiant qu'à `POST /api/integrations/trainingpeaks/connect`.
- Le Worker se connecte chez TrainingPeaks **avant** de rien conserver ; identifiants refusés = rien d'écrit.
- Chiffrement AES-GCM (`src/server/credential-vault.ts`, partagé avec Final Surge) avant écriture dans D1 (`user_trainingpeaks`, migration `0008`). Clé maître : secret du Worker `TRAINING_PEAKS_ENCRYPTION_KEY`, 32 caractères au moins, jamais dans D1 ni dans le navigateur.
- Aucun mot de passe dans le stockage local ni dans les journaux. La déconnexion supprime la ligne.

```sh
npx wrangler secret put TRAINING_PEAKS_ENCRYPTION_KEY -c wrangler.app.toml
```

Sans ce secret, les routes répondent 503 `integration_not_configured`.

## Interfaces TrainingPeaks utilisées (non documentées)

1. Connexion par le formulaire de `home.trainingpeaks.com/login` → cookie `Production_tpAuth` (`infra/integrations/trainingpeaks/login.ts`, isolé pour être réécrit).
2. `GET tpapi.trainingpeaks.com/users/v3/token` (cookie) → jeton Bearer d'environ une heure.
3. `GET tpapi.trainingpeaks.com/users/v3/user` → identifiant d'athlète.
4. `GET tpapi.trainingpeaks.com/fitness/v6/athletes/{athlète}/workouts/{début}/{fin}` → séances planifiées, **structure d'intervalles comprise** (champ `structure`) : une seule lecture par synchronisation, pas de lecture par séance comme chez Final Surge.

## Conversion des séances

- Filtre : vélo (types 2 et 8) **et** unité de puissance (`percentOfThresholdPower` ou `watts`) **et** au moins un bloc chronométré avec cible. Course, natation, séances à fréquence cardiaque, vélo libre : ignorés, avec la raison dans les diagnostics de la réponse.
- Répétitions dépliées (50 au plus par groupe, 2 000 étapes par séance).
- % du seuil → fraction de FTP ; watts → watts, convertis en fraction de FTP avec la FTP de Ma Moulinette à l'import.
- Une plage sur un palier = bande de consigne (milieu en mode ERG) ; sur un échauffement ou un retour au calme = rampe.
- Étape en distance ou à durée ouverte : ignorée avec un avertissement ; aucune durée ni puissance inventée.
- La cadence n'est pas lue (format non vérifié).
- Identifiant stable `tp-…` : plusieurs appareils convergent vers une seule séance ; `source.provider = 'trainingpeaks'` (accepté par la synchronisation du compte, `infra/sync/protocol.ts`).

## Renvoi des séances roulées

Une séance importée de TrainingPeaks et **menée au bout** y repart seule, en FIT ; arrêtée avant la fin, le récapitulatif propose de l'envoyer (règles et écran : [design/recap.md](../design/recap.md), « Renvoi à la plateforme de la séance »). Code : `app/plan-return.ts` (quand), `domain/workout/plan-return.ts` (où), `infra/net/activity-upload.ts` (page), route `activity` (Worker).

- **Roulée le jour prévu** : `POST tpapi.trainingpeaks.com/fitness/v6/athletes/{athlète}/workouts/{séance}/filedata` ; le fichier se pose sur la séance planifiée, qui devient réalisée (prévu face au réalisé).
- **Roulée un autre jour** (ou sans date prévue) : `POST /fitness/v7/athletes/{athlète}/workouts/filedata` ; TrainingPeaks crée une séance ce jour-là, la séance prévue reste à faire.
- Corps JSON, jeton Bearer : `{ workoutDay: 'AAAA-MM-JJT00:00:00', data: <FIT en base64>, fileName, uploadClient }`. Réponses : un tableau de séances (v6) ou `{ workoutIds, activityWorkoutIds }` (v7). Un refus arrive en texte (« File has already been uploaded »…), rendu tel quel au cycliste.
- **Origine** : relevé le 25 novembre 2026 dans le code de leur application web (`app.trainingpeaks.com`, release `20261124-623c47a`, fonction `uploadWorkoutAndActivityFiles`) ; **jamais exécuté contre un vrai compte**. `uploadClient` vaut chez eux « TP Web App » ; nous déclarons « Ma Moulinette ».

## Routes Ma Moulinette

`GET status`, `POST connect`, `POST workouts` (fenêtre de 14 jours), `POST activity` (renvoi d'une sortie : `{ fit, fileName, workoutDay, workoutKey? }`, 20 Mo au plus), `POST disconnect`, sous `/api/integrations/trainingpeaks/`. Les mutations exigent la session et l'en-tête anti-CSRF.

## Validé le 24 novembre 2026 (compte athlète premium, 12 séances sur 14 jours)

- **Connexion** : formulaire ASP.NET `home.trainingpeaks.com/login` avec `Username` (nom d'utilisateur, pas courriel), `Password`, jeton anti-falsification (cookie + champ caché `__RequestVerificationToken`) et les champs `CaptchaHidden`, `CaptchaToken`, `SelectedMfaMethod`, `Attempts`. **La connexion réussit avec un jeton reCAPTCHA vide**, depuis un script. Mauvais identifiants : « The username or password you entered is incorrect ».
- `GET /users/v3/token` → `{ success, token: { access_token, token_type, expires_in, refresh_token, scope, expires, auth_provider } }`.
- `GET /users/v3/user` → `user.athletes[0].athleteId` (identifiant d'athlète lu en priorité), `user.personId` en repli.
- `GET /fitness/v6/athletes/{athlète}/workouts/{début}/{fin}` → tableau de séances : `workoutId`, `title`, `description`, `workoutDay` (`AAAA-MM-JJThh:mm:ss`), `workoutTypeValueId` (2 = vélo, 7 = jour de repos, 100 = autre), `totalTimePlanned` (heures), `structure` (objet, `null` sans structure).
- `structure` : `{ primaryLengthMetric: 'duration', primaryIntensityMetric: 'percentOfFtp', structure: [ … ], polyline }`. Chaque élément est `type: 'step'` (longueur `1 repetition`) ou `type: 'repetition'`, avec `steps`. Une étape : `length { value, unit: 'second' }`, `targets: [{ minValue, maxValue? }]` (`minValue` seul = palier, avec `maxValue` = plage), `intensityClass` (`warmUp`, `active`, `rest`, `coolDown`), `openDuration`, `name`, `notes`.
- Fixtures de test : `src/infra/integrations/trainingpeaks/__tests__/real-workouts.ts` (vraies structures anonymisées).

## Pas encore rencontré (à surveiller)

1. **Cibles en watts**, **fréquence cardiaque**, étapes **en distance** : prises en charge d'après les outils communautaires, jamais vues dans le compte d'essai (tests construits à la main).
2. **Cadence** : aucune cible de cadence dans les séances d'essai ; non lue.
3. **Double authentification** : le formulaire a un champ `SelectedMfaMethod`, non géré. Comptes Google ou Apple : pas de mot de passe, donc impossibles.
4. **Comptes gratuits** : les séances structurées sont-elles lisibles ? Essayé seulement avec un compte premium.
5. **Anti-robot depuis Cloudflare** : l'essai est parti d'une machine personnelle ; l'adresse d'un Worker Cloudflare peut être traitée autrement (reCAPTCHA v3 note le trafic). À confirmer sur l'aperçu déployé.
6. **Renvoi des sorties** : le dépôt sur une séance planifiée n'a jamais été essayé sur un vrai compte (réponse, rapprochement prévu/réalisé, valeur d'`uploadClient` acceptée, second dépôt sur la même séance). À vérifier avec une vraie sortie.
7. Conditions d'utilisation de TrainingPeaks ; limiter les appels pour ne pas faire bloquer le compte (une connexion + une lecture par synchronisation).
