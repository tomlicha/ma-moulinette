# Motivation et gamification

Réflexion ouverte le 3 décembre 2026. **Rien n'est codé, rien n'est décidé** : ce fichier propose une direction et les questions à trancher. Une fois les choix faits, il devient la référence permanente du sujet.

## Ce qu'on cherche

Le home trainer pose trois problèmes différents. Une mécanique n'a d'intérêt que si elle en résout un.

| Problème | La question du cycliste |
|---|---|
| Monter sur le vélo | « Pourquoi ce soir ? » |
| Tenir pendant la sortie | « Encore 20 minutes à regarder la route ? » |
| Revenir pendant des mois | « Est-ce que je progresse ? » |

Réussite : le cycliste roule **plus régulièrement** et **se voit progresser**. Pas : il passe le plus de temps possible dans l'application.

## Point de départ

**Ce qui motive déjà** : les décors et les vraies routes (Alpe d'Huez et ses 21 virages, Mont-Tremblant, GP de Montréal), le vélodrome un jour d'arrivée, la route arc-en-ciel, Noël ; la séance de groupe, le suivi d'un coureur, l'aspiration, les dépassements ; en séance, les arches des paliers et les « blocs tenus » du récapitulatif.

**Ce qui manque : l'application n'a aucune mémoire.** L'enregistrement d'une sortie ne vit qu'en mémoire : il sert au récapitulatif et à l'export, puis disparaît. Aucune sortie d'aujourd'hui ne peut être comparée à une précédente. Strava et intervals.icu ne nous donnent que des droits d'écriture. Tout ce qui suit dépend donc d'un **carnet des sorties**.

## Contraintes qui orientent les choix

| Contrainte | Conséquence |
|---|---|
| Très peu de coureurs (application Strava limitée à 10 athlètes) | Un classement serait vide. La motivation doit marcher **seul**, puis en petit cercle. |
| Public qui s'entraîne (séances TrainingPeaks, Final Surge, intervals.icu, Garmin) | La gamification ne doit jamais pousser contre le plan ni contre le repos. |
| Budget JS de lancement presque au plafond (160 Kio) | Tout se charge à la demande. |
| Synchronisation : 1 000 éléments par compte, 32 000 caractères chacun ([`protocol.ts`](../../src/infra/sync/protocol.ts)) | Un élément par sortie, partagé avec les séances, finirait par saturer : regrouper par mois, ou une table dédiée. |
| Puissance, masse, fréquence cardiaque : données de santé | Carnet local d'abord, synchronisé avec le compte seulement, effaçable. |
| HUD très tenu, écrans sans défilement, téléphone en paysage | Peu d'éléments, bien choisis. |

## Principes proposés

1. **Récompenser le progrès et la régularité, pas le temps passé.**
2. **La semaine, pas le jour.** Le repos fait partie de l'entraînement : aucune série quotidienne.
3. **Contre soi d'abord.** Les autres viennent en plus.
4. **Que du vrai.** Chaque récompense correspond à une mesure ou à une route réellement roulée.
5. **Pendant l'effort, une information à la fois**, courte, jamais de fenêtre.
6. **Jamais de culpabilité.** Rien ne se perd, rien en rouge ; un retour après une pause est bien accueilli.
7. **Tout se coupe** pour qui veut seulement rouler.

## Quatre boucles de motivation

| Échelle | Ce qui accroche | Mécanique |
|---|---|---|
| La minute | « Je peux le battre » | Fantôme, temps intermédiaires, record en vue, bloc tenu |
| La sortie | « J'ai fait quelque chose » | Faits marquants au récapitulatif |
| La semaine | « J'ai tenu mon rythme » | Objectif choisi, semaines d'affilée |
| La saison | « Regarde le chemin parcouru » | Carnet de routes, cumuls, courbe de puissance, rendez-vous saisonniers |

### Pendant la sortie

- **Fantôme** : ton meilleur passage sur une montée ou un tour, dessiné comme un coureur translucide, avec l'écart (« −4 s »). La pièce maîtresse, et à moindre coût : la physique est déterministe et la vue sait déjà dessiner d'autres coureurs. Sortie libre seulement.
- **Sans passage précédent**, un meneur d'allure à la puissance choisie (% FTP) tient ce rôle (EF-12 de l'[analyse](../analyse-technique.md)) ; la séance de groupe en a déjà la logique.
- **Temps intermédiaires** : un par virage de l'Alpe d'Huez, par tour au vélodrome, au sommet du col.
- **Record en vue** : « meilleur 5 min en vue » quand la puissance glissante s'en approche.
- **En séance** : la séance reste le seul objectif. Un bloc tenu allume l'arche suivante ; pas de chrono ni de fantôme.

### À la fin de la sortie

**Trois faits marquants au plus** dans le récapitulatif ([recap.md](recap.md)), le meilleur d'abord : record de puissance, record sur une route, objectif de la semaine atteint, palier de cumul franchi, tous les blocs tenus. Exemple : « Meilleure puissance sur 5 min : 262 W (+4) ».

- Les records se comptent **sur 90 jours et depuis toujours** : après une blessure ou un hiver, il reste des records à portée.
- Aucun record annoncé sur les toutes premières sorties : tout en serait un.
- Un jour sans exploit reçoit un fait simple et juste (« 2ᵉ sortie de la semaine »), pas un compliment inventé.

### La semaine

- Objectif **choisi par le cycliste** (nombre de sorties ou durée), un anneau discret sur l'accueil.
- Avec des séances planifiées importées (elles portent leur date), **l'objectif est le plan** : la récupération prévue compte autant que le fractionné.
- **Semaines d'affilée**, avec un joker : une semaine manquée par mois ne casse pas la série.

### La saison

- **Carnet de routes** : un tampon par parcours bouclé, le meilleur temps, la date.
- **Cumuls parlants** : dénivelé en « Everest » (8 848 m), distance en trajets réels.
- **Courbe de puissance personnelle** (déjà prévue par l'analyse).
- **Rendez-vous** : Noël existe ; une semaine de juillet ; une date d'objectif choisie (un 70.3) avec le chemin jusqu'à elle.
- **Récompenses visibles dans le monde** : maillots et casquettes gagnés (à pois après l'Alpe). **Jamais d'avantage physique** : l'analyse envisageait vélos et roues comme levier de progression, je propose d'y renoncer, car les temps et les fantômes ne seraient plus comparables.

### Le cercle

À faire après le reste, et pensé pour dix personnes :

- **« Allez ! »** : un encouragement envoyé à un coureur en ligne.
- **Défi commun** : le dénivelé cumulé de tout le cercle sur le mois. Coopératif : le moins fort y contribue.
- **Fantôme d'un ami**, s'il l'a autorisé.

## Ce que je déconseille

| Mécanique | Pourquoi |
|---|---|
| Points d'expérience et niveaux | Récompensent surtout le temps passé ; peu crédibles auprès de qui suit ses watts. |
| Série quotidienne | Pousse à rouler fatigué ou malade, et décourage d'un coup quand elle casse. |
| Classement mondial | Vide aujourd'hui ; demanderait ensuite un anti-triche (masse déclarée). |
| Monnaie et boutique | Beaucoup de travail, aucun des trois problèmes résolu. |
| Notifications insistantes | Culpabilité. |

## Ce qui compte comme un exploit

- Puissance **mesurée** seulement ; le trainer simulé est exclu.
- Chronos **en solo** : la séance de groupe impose son allure et l'aspiration retire jusqu'à 35 % de traînée.
- La masse est gardée avec chaque temps, puisqu'elle le change.
- La montée en ascenseur ne compte pas (déjà le cas).
- Vélo et course à pied ont des carnets séparés.

## Lots proposés

| Lot | Contenu | Ce que le cycliste y gagne | Taille |
|---|---|---|---|
| 1 | **Carnet des sorties** (résumé, meilleures puissances, temps par route) et **faits marquants** au récapitulatif | Chaque sortie dit ce qu'elle a apporté | M |
| 2 | **Objectif de la semaine** sur l'accueil, plan compris | Une raison de monter sur le vélo | S à M |
| 3 | **Chronos et fantôme**, d'abord l'Alpe et le Col des Érables | Un adversaire à sa mesure, tous les soirs | L |
| 4 | **Carnet de routes**, cumuls, courbe de puissance, maillots | Le chemin parcouru, visible | M à L |
| 5 | **Cercle** : encouragements, défi commun, fantômes d'amis | Ne plus rouler tout à fait seul | M à L |

Le lot 1 va avec ses faits marquants : un carnet seul ne se verrait pas. Les lots 2 et 3 peuvent s'échanger selon la réponse à la question 2.

## Esquisse technique

- `src/domain/progress/` : résumé d'une sortie, meilleures puissances sur fenêtres glissantes, chronos par tronçon, règles de la semaine, choix des faits marquants. Pur et testé.
- `src/infra/storage/` : le carnet, et la trace (distance à 1 Hz) des seuls meilleurs passages pour les fantômes.
- `src/app/` : tenir le carnet **au fil de la sortie**, pas seulement au récapitulatif. Au passage, cela permettrait de retrouver une sortie après une page fermée par erreur.
- `src/ui/progress/` chargé à la demande ; un module dans `src/composition/`.
- Chaque lot : scénarios sur les cinq profils et une entrée de nouveauté.

## Questions à trancher

1. **Pour qui ?** Toi et quelques proches, ou un public plus large à terme ? Cela décide du poids du cercle.
2. **Qu'est-ce qui te ferait monter sur le vélo** : battre tes temps, tenir ton plan, explorer des routes, rouler avec d'autres ?
3. **Sans points ni niveaux**, d'accord ?
4. **Historique** : partir de zéro, ou reprendre les sorties passées (import de fichiers FIT ; lecture depuis intervals.icu, droit à vérifier) ?
