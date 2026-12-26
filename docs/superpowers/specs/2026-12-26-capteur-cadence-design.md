# Capteur de cadence vélo (approuvé par Tom le 2026-12-26)

## Intention
Certains home trainers ne mesurent pas la cadence : le cycliste peut ajouter un capteur à part pour la voir et
qu'elle compte dans la sortie.

## Objectifs
- Appareil facultatif, Bluetooth standard Cycling Speed and Cadence (0x1816), données de manivelle.
- Discret tant qu'il n'est pas ajouté : un lien « Ajouter un capteur de cadence » dans la ligne d'état du garage, à
  côté de « J'ai un Zwift Cog ».
- Une fois connu : une ligne « Capteur de cadence · état ou tr/min › » sur l'affiche du trainer.
- Une fenêtre (plein écran sur téléphone), ouverte par le lien ou la ligne : nom, état, cadence en direct, Chercher,
  Autre capteur, Déconnecter, Oublier.
- Reconnexion automatique au lancement, comme les autres appareils.
- Priorité : tant qu'il envoie des mesures, sa cadence remplace celle du trainer ; s'il se tait ou se déconnecte,
  celle du trainer reprend. Affichage, enregistrement, son, braquet et démarrage automatique l'utilisent.
- Un capteur qui ne donne que la vitesse : la fenêtre le dit.

## Non-objectifs
- Rouler sans trainer ; la vitesse par capteur de roue ; la course à pied ; ANT+.
- Pas de troisième affiche dans le garage.

## Contraintes
- Couches et classes à responsabilité unique (docs/architecture.md), rien dans main.ts.
- Entrée de nouveauté ; scénario e2e sur les cinq profils (joué par la CI).

## Approches
1. **Appareil à part, comme la ceinture cardio (retenue)** : rôle `cadence` dans le gestionnaire d'appareils,
   mesures fusionnées par le hub. Réutilise reconnexion, mémoire des appareils et calcul de manivelle.
2. Affiche dédiée dans le garage : plus visible, mais encombre l'écran pour un besoin secondaire. Écartée par Tom.
3. Capteur rattaché au trainer (seconde source de l'adaptateur) : mêle deux connexions dans une classe. Écartée.

## Laissé au réalisateur
Libellés exacts, dessin de la fenêtre (design-iteratif), capteur simulé pour le développement et l'e2e.
