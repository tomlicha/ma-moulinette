# Fiche App Store

Ce qu'il faut saisir dans App Store Connect pour soumettre la coquille iOS. Construction et envoi : [README](../README.md#coquille-ios-ipad-iphone).

## Page de la version

| Champ | Valeur |
|---|---|
| Sous-titre (30 caractères) | Ton home trainer prend vie |
| Mots-clés (100) | home trainer,vélo,cyclisme,entraînement,puissance,cardio,parcours,indoor,séance |
| URL d'assistance | https://mamoulinette.com |
| URL de la politique de confidentialité | https://mamoulinette.com/confidentialite.html |
| Catégorie | Santé et remise en forme (secondaire : Sports) |
| Prix | Gratuit |
| Pays | Tous sauf la Chine continentale (évaluation de sécurité et déclaration IA exigées) |

Description :

```
Ma Moulinette transforme tes séances sur home trainer en sorties.

Connecte ton home trainer et ton capteur cardio en Bluetooth, choisis un parcours et pédale dans un monde en 3D.

• La résistance suit la pente du parcours, ou la puissance de ta séance
• Suis tes données en direct : puissance, cadence, fréquence cardiaque
• Fais des séances structurées ou des sorties libres
• Roule avec d'autres cyclistes
• Relève des défis et compare tes temps sur les segments
• Envoie tes sorties sur Strava

Un compte n'est pas nécessaire pour commencer à rouler.

La compatibilité dépend du modèle de home trainer.
```

Captures : `node tools/appstore/screenshots.cjs <dossier>` (iPhone à Dynamic Island, écran moyen, 2622 × 1206, iPad 13 pouces 2752 × 2064 ; trainer simulé, serveur de dev).

## Confidentialité de l'app

D'après [la politique](../public/confidentialite.html) : **des données sont collectées**, aucune pour le suivi publicitaire.

| Type Apple | Ce que c'est | Lié à l'identité | But |
|---|---|---|---|
| Nom | nom affiché (compte facultatif) | Oui | Fonctionnalité de l'app |
| Identifiant d'utilisateur | identifiant d'athlète Strava | Oui | Fonctionnalité de l'app |
| Forme physique | sorties, puissance, cadence, masse, FTP | Oui | Fonctionnalité de l'app |
| Santé | fréquence cardiaque (fichier de la dernière sortie) | Oui | Fonctionnalité de l'app |
| Identifiant de l'appareil | numéro tiré au hasard des rapports | Non | Analyses |
| Données de plantage, de performances, autres diagnostics | rapports de panne et de fluidité (les rapports de panne citent les noms affichés) | Oui | Fonctionnalité de l'app |

## Classification d'âge

Aucun contenu sensible. Répondre oui à l'échange entre utilisateurs : les noms affichés sont visibles des autres coureurs (pas de messagerie).

## Notes pour la vérification

```
Ma Moulinette is an indoor cycling training app. It connects over Bluetooth to smart trainers, heart rate monitors and power/cadence sensors (native CoreBluetooth). No account is required; signing in with Strava is optional and only used to upload rides. To try it without a trainer: open the "Appareils" screen (button "Brancher" on the home screen), tap "Mode démo (sans home trainer)", go back home and start the ride. Account deletion: account menu > "Mes données".
```

## Compte de démonstration

Apple demande un accès sans compte Strava. Secret du Worker de production, 16 caractères au moins (sans lui, la démonstration est fermée) :

```bash
npx wrangler secret put DEMO_LOGIN_CODE -c wrangler.app.toml
```

Dans l'appli : panneau du compte (ordinateur du garage) > « Code de démonstration ». Le compte « Coureur démo » est privé (ni salle en ligne, ni classements, ni amis, ni rendez-vous) ; « Mes données » le supprime, le code le recrée. À ajouter aux notes de vérification :

```
Demo account (no Strava needed): on the home screen open the computer in the garage, tap "Code de démonstration" and enter: <code>. Account deletion: account menu > "Mes données".
```

## Risques connus avant de soumettre

1. **Connexion Strava sans « Se connecter avec Apple »** (règle 4.8).
2. **Site web emballé** (règle 4.2) : le Bluetooth natif est l'argument, à dire dans les notes.
3. **Jamais essayé sur un vrai appareil.**
