# Zones de fréquence cardiaque

Ma Moulinette ne calcule pas de zones cardiaques : elle **importe celles du sportif** depuis les plateformes qui les donnent, et affiche la zone à côté des battements dans le HUD (« bpm · Z3 »), à vélo comme en course.

## Les plateformes

| Plateforme | Ce qu'elle donne | Autorisation |
|---|---|---|
| intervals.icu | Une échelle par sport (course et vélo distinctes) : `sport-settings`, `hr_zones` (le dernier plafond, la fréquence maximale, est écarté) | `SETTINGS:READ` ; un compte relié avant doit réautoriser |
| Strava | Une seule échelle (`GET /athlete/zones`), appliquée aux deux sports | `profile:read_all`, demandée seulement à l'import (`/api/auth/login?zones=1`) |
| Garmin | Rien : l'accès obtenu ne couvre que les séances | |
| TrainingPeaks, Final Surge | Pas d'API publique pour les zones : non repris | |

## Dans l'application

Garage, affiche du cardio, « Zones » : les zones en place par sport, « Importer d'intervals.icu », « Importer de Strava », « Effacer ». Une plateforme non autorisée propose « Autoriser » ; l'import reprend au retour de sa fenêtre. Un import raté n'efface rien.

Elles sont gardées **sur l'appareil** (`mamoulinette.hrZones`), pas synchronisées avec le compte. Tout est chargé à part (`composition/heart-rate.ts`).

## Les zones venues de Strava : 7 jours au plus

Strava interdit de garder ses données plus de 7 jours (API Policy 6.2). Elles sont donc **relues** au lancement et au retour sur la page quand leur lecture date de plus d'un jour, et **effacées** après 7 jours sans l'avoir été (hors ligne, compte déconnecté, accès retiré) ; Strava sera redemandé à la prochaine occasion, sauf accès refusé. Une échelle de course retouchée à la main devient celle du coureur : elle reste. intervals.icu et la saisie à la main n'expirent pas. Décidé le 3 décembre 2026.

## L'écran « Zones de course »

Depuis la fiche du coureur (accueil, par la progression), « Zones de course » : à gauche l'**allure au seuil** (pas de 5 s ou saisie « 4:45 », de 2:30 à 10:00) et les six zones d'allure qui en découlent ; à droite les **zones cardiaques de course**, cinq par défaut (ou le nombre importé), saisies plafond par plafond ou importées (« Importer… »). Rien n'est gardé avant « Enregistrer ».

L'allure au seuil cale le HUD, le récapitulatif, les séances de course et leurs durées estimées ; elle **suit le compte** (réglage synchronisé `run-pace`). Les zones cardiaques restent sur l'appareil.

## Pas encore

- Temps passé par zone cardiaque dans le récapitulatif.
- Saisie à la main des zones **vélo** (celles de course se saisissent sur l'écran « Zones de course »).

Ni la forme des réponses d'intervals.icu ni celle de Strava n'a été essayée sur un vrai compte.
