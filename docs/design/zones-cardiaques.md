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

## Pas encore

- Temps passé par zone cardiaque dans le récapitulatif.
- Saisie à la main.

Ni la forme des réponses d'intervals.icu ni celle de Strava n'a été essayée sur un vrai compte.
