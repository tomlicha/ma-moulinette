# Séance de groupe : un peloton qui vit

26 décembre 2026. Taille : petite. **Approuvée par Tom le 26 décembre 2026.** Fonction actuelle : [groupe.md](../../design/groupe.md).
Premier de trois lots demandés par Tom : **A** un peloton qui vit (ce document), **B** tes jambes te placent, **C** la balade de groupe sans séance. B et C ont leur propre conception.

## Intention

La séance de groupe paraît figée : les autres sont sur une grille fixe, toujours devant, à la même vitesse au centimètre.
**But** : voir un groupe qui roule ensemble, où les places bougent.
**Hors sujet** : l'effet de la puissance sur la place (B), la sortie sans séance (C), le suivi en sortie libre, la physique, l'aspiration, le protocole, le fichier d'activité.
**Raté si** : quelqu'un masque son propre cycliste, les vélos font du va-et-vient, ou deux écrans montrent un ordre différent.

## Ce qu'on voit

1. **Relais.** Le coureur de tête mène environ 30 s, s'écarte, redescend le long du groupe ; les autres avancent d'une place. Soi compris.
2. **Au milieu du groupe.** Sa place change avec les relais : des coureurs devant, à côté, derrière.
3. **Selon le bloc.** En récupération, on roule serré, à deux ou trois de front ; à l'effort, la file s'étire.
4. **Arrêt.** Qui ne pédale plus glisse à l'arrière et sort des relais ; il y revient en repédalant.
5. **Caméra.** Quand des coureurs sont derrière soi, elle recule et monte **légèrement** (choix de Tom) ; sinon elle revient. Sans à-coup. Repère de départ : de 4,4 m à environ 6 m en arrière, de 1,85 m à environ 2,3 m de haut.
6. **Meneur.** La couronne reste sur le créateur du groupe (celui qui choisit les routes), où qu'il soit dans le peloton. Le chevron hors champ ne sort que s'il est séparé du groupe (plus de 30 m), pas parce qu'il est juste derrière.

## Règles

- Personne entre la caméra et soi : derrière, les autres se placent sur les côtés.
- La ligne centrale n'est jamais franchie (règle des dépassements).
- Aucun saut : arrivée, départ, relais et changement de bloc se font en glissant.
- Un membre que le réseau montre à plus de 30 m reste où il est, comme aujourd'hui.
- Hors séance de groupe lancée, rien ne change.
- **Réglé à la réalisation :** la caméra ne montre que le premier rang de derrière (jusqu'à 3,3 m) ; les rangs suivants sont placés dans son dos, sans quoi leurs casques venaient en gros plan au bas de l'image.
- **Réglé après relecture :** le peloton suit la consigne moyenne de la minute en cours (pas celle de l'instant), un relais se fait en plusieurs temps (environ 6 s), et les coureurs du peloton ne passent pas par la logique des dépassements.

## Façons de faire envisagées

| | Façon | Ce qu'on échange |
|---|---|---|
| A | Chaque appareil calcule les places à partir de l'horloge commune, de la liste des membres et de la séance | rien de plus à envoyer ; un arrêt peut être vu avec une fraction de seconde de décalage d'un écran à l'autre |
| B | L'appareil du créateur décide et diffuse les places | un seul arbitre ; retard, à-coups, et tout casse s'il se déconnecte |

**Retenu : A.** Caméra : légèrement reculée (choix de Tom), plutôt qu'inchangée.

## Vérifications

- Tests unitaires : même ordre vu par chaque membre, pas de superposition, ligne centrale jamais franchie, aucun saut, coureur arrêté à l'arrière, personne dans l'axe derrière soi.
- Scénario e2e de séance de groupe étendu, joué par la CI sur les cinq profils.
- Captures du peloton à 2, 5 et 16 coureurs (skill `design-iteratif`, coureurs virtuels).
- Entrée de nouveauté `improved` ; `groupe.md` mis à jour.

## Laissé à la réalisation

Durée des relais, vitesse de glissement, écarts selon l'intensité, recul exact de la caméra (réglés à l'œil) ; découpage des classes.

## Suite : exigences déjà notées pour les autres lots

- **Lot C, balade libre en groupe** (demande de Tom, 26 décembre 2026) : chacun a sa propre dynamique en fonction de son effort ; on ne rejoue pas le point commun du groupe. À concevoir et faire approuver avant de coder.
