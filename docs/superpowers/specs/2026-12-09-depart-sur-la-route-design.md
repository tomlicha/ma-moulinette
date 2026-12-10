# Attendre le départ sur la route, plus dans le garage

Spécification du 9 décembre 2026, approuvée par Tom. Modifie le déroulé de [2026-12-08-garage-vers-sortie-design.md](2026-12-08-garage-vers-sortie-design.md) (points 2 à 4) ; la porte sur le vrai monde ([2026-12-08-porte-sur-le-monde-design.md](2026-12-08-porte-sur-le-monde-design.md)) ne change pas.

## L'idée

« Rouler » fait **sortir le cycliste du garage sans s'arrêter**, jusqu'au départ du parcours. Il s'arrête là, un pied à terre, et **c'est sur la route qu'il attend** le premier coup de pédale (ou la première foulée).

Aujourd'hui, il attend ce coup de pédale à la porte, dans le garage.

## Objectifs, non-objectifs, anti-objectifs

- **Objectif** : une fois le monde prêt, aucun geste du cycliste n'est nécessaire pour que le personnage quitte le garage.
- **Objectif** : l'écran Sortie est là dès qu'il est dehors, chrono et distance à zéro, avec « Pédale pour partir » (« Cours pour partir » en course).
- **Objectif** : la sortie (chrono, distance, enregistrement) ne démarre qu'au premier coup de pédale réel.
- **Non-objectif** : changer la porte sur le monde, la sonde de l'appareil, le retour au garage, ou la façon dont une séance démarre.
- **Anti-objectif** : un saut de cadrage, de pose ou de place au passage ; un pédalage sur place pendant l'attente.

## Approches

| | Approche | Ce qu'elle coûte | Retenue ? |
|---|---|---|---|
| A | Réutiliser le passage par la porte : il sort, freine au point 0, l'écran Sortie s'affiche, et le relais du départ (`GarageDeparture`) attend là le premier coup de pédale. | Faible. Un nouveau dessin : le pied à terre sur la route (pose du garage reprise). | **Oui** (Tom, 9/12) |
| B | Laisser le départ automatique de l'écran Sortie (`AutoStart`) attendre le coup de pédale. | Il n'existe pas pour la course, ne sait pas partir derrière un ami, et lancerait la séance chargée, ce que « Rouler » ne fait pas aujourd'hui. | Non. |

## Le déroulé

1. **« Rouler »** : il décroche le vélo et va à la porte, comme aujourd'hui. Elle se lève dès que le monde est prêt ; sinon il attend devant, porte fermée (« Le monde se prépare… » au-delà de 8 s).
2. **Il sort aussitôt** : il franchit entièrement la porte, freine, et s'arrête au point de départ (le point 0 du trajet), puis pose le pied gauche à terre. En course à pied, il trottine et s'arrête debout.
3. **L'écran Sortie s'affiche** à cet instant (au passage de la caméra, comme aujourd'hui), le garage est libéré. Au centre en bas, « Pédale pour partir ».
4. **Premier coup de pédale** (ou première foulée) : la sortie démarre, la phrase disparaît, le pied remonte sur la pédale et il part.

### Les autres cas

- **Annuler** : le bouton reste tant qu'il n'est pas sorti (monde en préparation, trajet jusqu'à la porte). Sur la route, on quitte par les commandes de la sortie ; rien n'est enregistré.
- **Démarrer à la main** (« Démarrer la sortie », ou une séance) pendant l'attente : la sortie ou la séance démarre comme d'habitude, l'attente s'arrête.
- **Quitter l'écran Sortie** pendant l'attente : l'attente s'arrête, rien ne démarre.
- **Séance chargée** : « Rouler » lance la séance au coup de pédale (Tom, 10/12 ; avant, il ne démarrait que la sortie libre). Séance impossible (pas d'ERG) : sortie libre.
- **Avec un ami** : il attend à l'endroit où était l'ami quand la porte s'est ouverte ; au coup de pédale il part de là, et le suivi rattrape l'écart. Si l'ami quitte la route pendant l'attente, il part quand même de là.
- **Sans animation** (mouvements réduits, appareil trop lent, ancien menu) : fondu par le blanc, puis il attend directement au départ.
- **Monde indisponible** : comme aujourd'hui, l'écran Sortie montre l'erreur et la sortie démarre sans attendre.
- **Trainer ou tapis perdu pendant l'attente sur la route** : l'attente continue, elle reprend à la reconnexion. (Avant la sortie du garage, la déconnexion annule toujours le départ.)

## Ce qui change dans le code

- `src/app/garage-departure.ts` : le départ n'attend plus le coup de pédale pour sortir. Nouvelle phase `road` (sur la route, en attente), qui finit au coup de pédale, au démarrage à la main ou quand on quitte l'écran.
- `src/domain/garage/director.ts` : le geste « partir » freine pour s'arrêter exactement à la place du passage, puis pose le pied (`grounded`, de 0 à 1) avant `gone`.
- `src/domain/garage/door-portal.ts`, `src/render/ride-view.ts`, `src/render/riders/rider.ts` : l'avatar de la route sait poser le pied à terre (pose `solveStraddlePose`) et le reprendre.
- `src/ui/ride/` : la phrase « Pédale pour partir » sur l'écran Sortie.
- `src/composition/departure-kit.ts` : branchement (écran Sortie, départ automatique désarmé, sortie au coup de pédale).

## Contraintes

- Couches ([docs/architecture.md](../../architecture.md)), rien dans `main.ts`. Budget de lancement (165 Kio) : le code du départ reste chargé à part.
- Cinq profils : en CI le garage est en rendu dégradé, c'est le chemin sans trajet qui y passe. La sortie animée, l'arrêt et le pied à terre se vérifient sur l'appareil, et le dire dans la PR.
- iPhone bord à bord : la phrase respecte l'encoche.
- Nouveauté : une entrée `improved`, nouvelle (celle du 8/12 est déjà livrée) ; le texte de l'entrée du 8/12 reste vrai.
