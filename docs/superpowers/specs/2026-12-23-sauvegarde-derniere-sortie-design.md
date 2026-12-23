# Sauvegarde de la dernière sortie

23 décembre 2026. Taille : petit changement. Validé par Tom.

## Intention

Une sortie roulée ne doit pas être perdue parce qu'un export a échoué. Aujourd'hui la sortie détaillée ne vit qu'en mémoire : après un envoi raté, recharger ou fermer la page l'efface. D1 n'en garde qu'un résumé (`user_rides`).

- **But** : retrouver le fichier de sa dernière sortie, depuis n'importe quel appareil du compte, pour le télécharger ou le synchroniser de nouveau.
- **Hors sujet** : plantage ou fermeture en pleine sortie, avant la fin ; historique de plusieurs sorties ; sans compte (rien ne change).
- **Raté si** : une petite sortie d'essai efface une vraie sortie, une ancienne sauvegarde en remplace une plus récente, ou une sortie repart vers une plateforme sans un clic.

## Façons de faire envisagées

| | Façon | Gain | Coût |
|---|---|---|---|
| A | **Le fichier FIT dans D1, à la fin de chaque sortie** | exactement ce que reçoit Strava, petit (~100 Ko par heure), rien à reconvertir | on ne peut pas en recalculer le récapitulatif |
| B | Les mesures brutes (1 Hz, JSON) dans D1 | tout reste recalculable | plusieurs fois plus lourd, lié à la version de l'enregistreur |
| C | Sauvegarder seulement après un échec d'export | moins d'envois | sans réseau la sauvegarde échoue aussi ; page fermée avant l'export : rien |

**Retenu : A.**

## Règles

- **Quand** : à la fin de chaque sortie ou course (séance terminée, arrêt à la main, export d'une sortie en cours, départ de l'écran de sortie), sans attendre le résultat d'un export. Une sortie reprise puis terminée de nouveau remplace sa sauvegarde par la version complète.
- **Une par compte**, remplacée par une sortie plus récente. Même départ : la plus longue gagne. Une sauvegarde arrivée en retard (appareil resté hors ligne) n'écrase pas une plus récente.
- **Moins de 2 minutes** de chronomètre : ne remplace rien.
- **Échec ou hors ligne** : la sauvegarde attend sur l'appareil, puis part au retour du réseau ou au lancement suivant.
- **Récupération** : sur l'accueil, « Dernière sortie : date, durée » avec « Télécharger le FIT » et un bouton unique « Synchroniser », qui renvoie la sortie à tous les services reliés (Strava, intervals.icu, Nolio) ; sans aucun service relié, il propose de connecter Strava. Jamais d'envoi sans un clic.
- **Effacement** : avec le compte.
- **Place** (révisée le 23 décembre, choix de Tom) : plus discrète, en ligne en bas de l'écran de l'ordinateur du garage (« Dernière sortie · date, durée »). L'ancien menu, sans ordinateur, garde la pastille. Écartée : sur la roue centrale, plus visible et serrée sur téléphone.

## Contraintes

- Fréquence cardiaque et mesures seconde par seconde partent désormais automatiquement vers la base (Amérique du Nord) : `public/confidentialite.html` change dans le même changement.
- Une entrée dans les Nouveautés, et un scénario sur les cinq profils (voir `CLAUDE.md`).

## Laissé à l'implémentation

Routes, migration, stockage de l'attente sur l'appareil, mise en page de la ligne sur l'accueil.
