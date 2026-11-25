# Demande d'accès Garmin : envoi des sorties terminées

**Résultat : accès Starter accordé le 25 novembre 2026.** La suite (envoi de séances, déjà codé) est dans [garmin.md](garmin.md). Le reste de ce document garde la démarche telle qu'elle a été faite.

Préparé le 25 novembre 2026. Ce document est la démarche à suivre et le texte à déposer pour demander à Garmin l'accès qui permettrait d'envoyer **automatiquement** les sorties terminées de Ma Moulinette dans Garmin Connect, sans action de l'utilisateur. Rien n'est codé tant que Garmin n'a pas répondu.

## Ce qu'on demande, et ce que Garmin offre aujourd'hui

Le formulaire public du palier Starter propose cinq API : Activity, Courses, Health, Training, Women's Health. **Aucune n'est décrite comme permettant de créer une activité terminée** dans Garmin Connect (l'Activity API sert à récupérer les sorties de l'utilisateur). L'envoi de sorties tierces existe pour quelques partenaires (Zwift, TrainerRoad, Peloton cités par DC Rainmaker), apparemment par un accord distinct.

La demande doit donc dire clairement ce qu'on cherche, sans cocher une case qui n'y correspond pas :

1. Déposer le formulaire Starter (c'est la seule porte d'entrée publique).
2. Dans la description, demander explicitement l'**envoi d'activités terminées (FIT) vers le compte Garmin de l'utilisateur**, et demander à Garmin, si cela relève d'un autre programme, de nous orienter vers lui.
3. Cocher **Training API** : elle est réelle, couvre l'envoi de séances structurées au calendrier Garmin, et donne une première intégration utile si l'envoi de sorties est refusé.

Réponse la plus probable : refus de l'envoi de sorties, accord du palier Starter pour la Training API. À accepter : la Training API est utile (séances de l'éditeur sur la montre), mais ne remplace pas l'envoi de sorties. Si Garmin refuse, le chemin reste le bouton « Exporter FIT » et l'import manuel.

## Avant de déposer (dépend de Tom)

| Élément | État |
|---|---|
| Site public de l'application, avec une page de présentation | À faire : l'adresse du Worker (`workers.dev`) peut servir de départ, un domaine propre est préférable |
| Politique de confidentialité (données de santé : puissance, fréquence cardiaque, poids) | À écrire ; Garmin la demande |
| Adresse e-mail du projet (pas l'adresse personnelle) | À créer |
| Société | **Obligatoire** : le formulaire demande le nom légal de la société, son adresse et son site. Un particulier relève du palier Personal, en lecture seule, qui ne convient pas |
| Liste des sous-traitants qui verront des données Garmin | Cloudflare (Workers, D1, R2) ; rien d'autre aujourd'hui |

Formulaire : <https://www.garmin.com/en-US/forms/StarterGarminConnectDeveloperAccess/>. L'état d'ouverture du programme n'a pas pu être confirmé auprès de Garmin : des sources parlent d'une pause au printemps 2026, d'autres d'une réouverture le 21 octobre 2026. Ouvrir le formulaire pour le vérifier avant de rédiger quoi que ce soit.

## Réponses, champ par champ

Champs du formulaire vus le 25 novembre 2026. Les textes longs sont en anglais (le formulaire l'est). Ce qui est entre crochets est à toi : je ne l'invente pas.

| Champ | Réponse |
|---|---|
| Company Name (nom légal, 100 caractères max) | [nom légal de la société ; **un champ obligatoire, donc une société est nécessaire**] |
| Company Website URL | [adresse publique de l'application] |
| Company Privacy Policy URL | [adresse de la politique de confidentialité ; marqué « * » dans la copie collée, à fournir] |
| Contact Name, Job Title, Email | [ton nom] · [fonction, ex. Founder] · [adresse e-mail du projet] |
| Address, City, Country, Postal Code | [adresse de la société] |
| Primary business service | `Consumer software: indoor cycling training application (web app)` |
| Industry served | `Sports and fitness (consumer cycling)` |
| APIs | **Training API** cochée. Voir la note ci-dessous pour Activity API |
| Connected Garmin users, 12 mois | [ton estimation ; Starter va jusqu'à 1 000. Un chiffre réaliste vaut mieux qu'un chiffre flatteur] |
| Déjà en contact avec Garmin ou un distributeur | `No` (et laisser le nom du contact vide) |

**Note sur Activity API.** Elle sert à *lire* les sorties de l'utilisateur chez Garmin ; elle ne crée rien. Ne la coche que si on veut vraiment importer des sorties (étape 5 de [integrations.md](../integrations.md)) : cocher une API qu'on n'utilise pas se retourne contre nous, car Garmin impose ensuite ses conditions sur ces données. Ce qu'on veut vraiment (l'envoi de sorties) va dans la description ci-dessous.

### Brief overview of your application, the user experience and how the APIs will be used

> Ma Moulinette is a web application (installable PWA) for indoor cycling. The rider connects a smart trainer over Bluetooth and rides virtual routes or structured workouts built in the app's workout editor. Everything runs in the browser; a small cloud service stores the rider's account and settings.
>
> Two integrations with Garmin Connect would serve our riders:
>
> 1. **Workouts to the Garmin calendar (Training API).** A workout created in our editor can be sent to the rider's Garmin Connect calendar, so it also appears on their watch or bike computer for an outdoor session.
> 2. **Completed rides to Garmin Connect.** After an indoor ride, the app produces a standard FIT Activity file (cycling / virtual activity, with power, heart rate, cadence and per-step laps). Our riders want it to appear in their Garmin Connect history automatically, so their training load and records stay complete. Today they must download the file and import it by hand.
>
> We understand from public information that creating activities in Garmin Connect is currently limited to selected partners. **Could you tell us whether a route exists for an application like ours to upload completed activities on behalf of a user who has authorised it, and what the requirements are?** If it does not, we will start with the Training API only.
>
> The rider connects their Garmin account once from the account menu (OAuth, no password shared with us). Workouts are then sent on request from the editor and, if the capability is available, each finished ride is uploaded without further action. The rider can disconnect at any time, which deletes the tokens we hold.

### Business model for the products or services using this API access

[à choisir et à écrire exactement : gratuit sans publicité ; abonnement ; autre. Garmin le demande, il ne faut pas enjoliver.] Exemple si c'est gratuit :

> The application is free for riders. There is no advertising and no sale of data. Garmin-sourced data is shown only to the rider who owns it.

### Third-party services that process, analyze or store Garmin device-sourced data

> Cloudflare, Inc. — hosting and storage (Workers for the API, D1 database for account data and tokens, R2 object storage). No analytics provider and no AI provider receives Garmin-sourced data. Garmin-sourced data is never used to train AI models and is never sent to another platform.

Cette dernière promesse reprend les conditions de Garmin telles que la doc les rapporte ; la relire dans le contrat réel avant de la signer (voir « Conditions à relire » dans [integrations.md](../integrations.md)). Elle a une conséquence pour le code : une sortie importée de Garmin ne sera jamais renvoyée à Strava.

## Après la réponse

| Réponse de Garmin | Suite |
|---|---|
| Starter accordé, envoi d'activités refusé | Construire l'étape 4 de [integrations.md](../integrations.md) (séances vers Garmin) ; garder le bouton FIT pour les sorties |
| Starter accordé et envoi d'activités possible (programme partenaire) | Ajouter `garmin` à la passerelle ; envoi de la sortie à la fin de l'export, comme Strava aujourd'hui ([ride-export.ts](../../src/app/ride-export.ts)) ; entrée « Nouveautés » ; scénario e2e sur les cinq profils |
| Pas de réponse après deux semaines | Relancer par le support du portail développeur ; des témoignages signalent des demandes sans réponse |
| Refus total | Garmin reste en fichier seulement |

## Ce qui n'est pas dans cette demande

Le contournement avec identifiant et mot de passe de l'utilisateur (comme `garth`) reste écarté : il contrevient aux conditions de Garmin, casse sans préavis et expose le compte de l'utilisateur. Décision du 25 novembre 2026 : on demande l'accès officiel et on n'en construit pas d'autre.

Sources : [formulaire Starter](https://www.garmin.com/en-US/forms/StarterGarminConnectDeveloperAccess/) · [portail développeur Garmin](https://developerportal.garmin.com/developer-programs/connect-developer-api) · [aperçu du programme](https://developer.garmin.com/gc-developer-program/overview/) · [refonte du programme, 21 octobre 2026 (DC Rainmaker)](https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html)
