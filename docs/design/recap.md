# Récapitulatif de fin de sortie

Référence permanente de l'écran **Récapitulatif**, ouvert à la fin d'une séance ou d'une sortie, avec l'envoi à Strava. Toute évolution part de ce fichier et le met à jour. L'écran est une boîte de dialogue posée sur l'écran Sortie ([sortie.md](sortie.md)).

- Code : [`src/ui/recap/recap.ts`](../../src/ui/recap/recap.ts) (affichage, compte à rebours, états de l'envoi), [`src/ui/recap/recap.css`](../../src/ui/recap/recap.css) (style), [`src/ui/recap/recap-model.ts`](../../src/ui/recap/recap-model.ts) (calculs purs, testés), [`src/ui/recap/recap-demo.ts`](../../src/ui/recap/recap-demo.ts) (aperçu sans rouler).
- Branchement : `offerRecap()` dans [`src/composition/recap.ts`](../../src/composition/recap.ts) ; envoi et FIT par [`src/app/ride-export.ts`](../../src/app/ride-export.ts).
- Maquettes (claude.ai) : canevas [Direction graphique](https://claude.ai/artifact/XsuzQxwA5WEKoyn8Jxu4nP), rangées « Récapitulatif de fin de sortie » (propositions R1 à R3) et « Récap retenu » (sombre, clair, envoyée).
- Aperçu en développement : `?recap` (séance, Strava connecté), `?recap=libre`, `?recap=connexion`, `?recap=echec`, `?recap=aucun`, `?recap=carnets`. L'envoi y est simulé.

## Décisions

| Date | Décision | Pourquoi |
|---|---|---|
| 2026-11-14 | **Grand écran : R1 · Ligne d'arrivée**, une carte en verre centrée sur la scène floutée. Face à R2 « Bilan » (tableau de bord plein écran) et R3 « Envoi automatique » (feuille latérale). | La sortie reste en arrière-plan : on voit où on était. Une carte, quatre chiffres, une courbe, deux boutons. |
| 2026-11-14 | **Téléphone couché : R2 · Bilan**, quelle que soit la taille du téléphone. | Sur 390 px de haut, la carte de R1 n'aurait laissé qu'une courbe minuscule ; R2 range courbe, zones et 9 mesures sur un écran, sans défilement. |
| 2026-11-14 | **Envoi automatique** repris de R3 : si Strava est connecté, le bouton orange porte un compte à rebours de 30 s, puis l'envoi part seul. | L'utilisateur voulait automatiser l'export : sans aucun geste, la sortie arrive sur Strava. |
| 2026-11-24 | Compte à rebours de l'envoi automatique **porté de 8 à 30 s**. | Laisser le temps de renommer l'activité ou de renoncer avant le départ. |
| 2026-12-02 | **Une sortie, un seul fichier.** « **Continuer** », Échap et la reprise du pédalage **annulent** l'envoi programmé ; le compte à rebours reste à son début **tant qu'on pédale** ; « Terminer » envoie tout de suite ; quitter l'écran envoie, sauf si l'on pédale. Remplace la règle du 14/11 (« Continuer » envoyait tout de suite). « **Ne pas envoyer** » annule ; modifier le nom suspend. | Signalé par un utilisateur : rouler après la séance donnait deux fichiers sur les plateformes (la séance, puis la suite). |
| 2026-12-12 | **Plusieurs destinations** (Strava, intervals.icu, Nolio) : le bouton dit « Envoyer », leurs noms passent sur une seconde ligne. Une seule : « Envoyer à Strava ». Le champ s'appelle « Nom » dans tous les cas. | Écrits en entier sur le bouton et devant le champ, les trois noms débordaient de la carte. Écartés : bouton sur toute la largeur (carte plus haute), « Envoyer partout » (on ne voit plus où ça part). |
| 2026-11-14 | **Reprise du pédalage** (arrêt, puis 5 s pédalées) : le récapitulatif s'efface et la sortie figée est libérée. Remplace la règle des 60 s de pédalage après la fin de séance. | 60 s était trop long. L'arrêt préalable évite de fermer l'écran pendant qu'on mouline encore à la fin de la séance. |
| 2026-12-24 | **Qui pédale encore continue** : bilan ouvert et sortie qui roule, « Tu pédales encore : la sortie continue (5 s) », puis il se ferme comme avec « Continuer » et la route le redit. Toucher le bilan le garde ouvert. Complète la reprise du 14/11. | Rien ne disait à qui enchaînait sans s'arrêter que sa sortie continuait. Le décompte visible répond à la crainte d'un bilan disparu avant d'être lu. Écarté : fermer sans décompte. |
| 2026-11-14 | **Thème clair** « crème chaud » (jetons de [`src/style.css`](../../src/style.css), cartes de l'accueil) par défaut, **sombre** (verre du HUD) si le système le demande. | Mêmes thèmes que le reste de l'application. |
| 2026-11-14 | **Zones de la séance du HUD** (`--hz1` à `--hz6`), en **blocs pleins**, dans les deux thèmes. | Les teintes de `--z1` à `--z6` (écran Séances) paraissaient fades ; la courbe doit ressembler au profil vu pendant la séance. |
| 2026-11-14 | Le vert (`--ok`) pour « Séance terminée » et « blocs tenus », pas l'orange de l'application. | En thème clair, l'accent de l'application (orange brûlé) se confondrait avec l'orange Strava : le bouton Strava reste le seul orange de l'écran. |

## Quand il s'ouvre

- **Séance menée au bout du dernier palier** : la sortie est figée à cet instant (l'export s'y arrête), la sortie virtuelle continue derrière.
- **Arrêt manuel pendant une séance** : la séance est interrompue (non déclarée terminée), la sortie est figée et le récapitulatif s'ouvre, même si moins de 60 s ont été enregistrées.
- **Sortie arrêtée à la main** (« Arrêter la sortie » du menu), hors séance : la sortie est figée à l'arrêt.
- Un arrêt manuel ouvre le récapitulatif **quelle que soit la durée enregistrée**, y compris pendant une séance structurée. Il arrête alors la séance et la sortie virtuelle. Un arrêt subi (trainer perdu) n'ouvre pas le récapitulatif ; hors de l'écran Sortie non plus.
- **Reprise** : un arrêt (une seconde sans puissance ni cadence) puis **5 s de pédalage d'affilée** ferment le récapitulatif comme « Continuer » (l'envoi programmé est annulé). Cette règle vaut aussi après un arrêt demandé ; le pédalage sans arrêt est traité par la règle suivante. Règle : `RideRecorder.resumedAfter`, `RESUME_S` dans `app/ride-export.ts`.
- **Encore en train de pédaler** : la sortie roulant derrière le bilan (séance menée au bout), 5 s pédalées d'affilée depuis son apparition le ferment comme « Continuer ». Le décompte est posé sur la courbe ; un arrêt l'efface, un geste sur le bilan le suspend jusqu'au prochain arrêt. En course : « Tu cours encore » ; après une séance de groupe : « La séance de groupe est finie : tu continues en solo ». Une fois fermé, le même message passe sur la route. Pas de décompte après un arrêt demandé par le menu. Règle : [`app/ride-carry-on.ts`](../../src/app/ride-carry-on.ts).
- **Fin d'une sortie prolongée** : après « Continuer » ou une reprise, **120 s sans pédaler** figent la sortie à son dernier mouvement et le récapitulatif revient (compte à rebours compris) avec **toute** la sortie. Règle : `IDLE_END_S` dans `app/ride-export.ts`.
- **Suite d'une sortie déjà envoyée** (envoi sur un geste, ou après 30 s à l'arrêt, puis on repart) : elle ne part jamais seule ; le bouton dit « Envoyer la suite à … ». Oublié au retour à l'accueil ou à la séance suivante.
- La sortie figée reste celle de l'export jusqu'à ce que le cycliste continue (« Continuer » ou reprise). Si elle n'est pas déjà partie, l'export suivant couvre alors toute la sortie, séance comprise.

## Grand écran (R1)

Carte de 780 px au plus, centrée, sur la scène floutée (`::backdrop`, flou de 7 px et voile). De haut en bas :

1. « ✓ Séance terminée » (ou « Sortie terminée »), le nom de la séance (52 px), le lieu, le jour et l'heure de départ ; à droite la pastille « 3 blocs tenus sur 3 » (séance seulement).
2. Quatre chiffres (44 px) : durée, distance, puissance moyenne, TSS.
3. Une ligne : NP, IF, FC moyenne, cadence, travail, D+ (une mesure absente n'est pas affichée).
4. La courbe : consignes en blocs de zone, puissance réelle en trait, FTP en pointillé ; en sortie libre, la puissance elle-même en blocs de zone. Légende dessous.
5. Les actions, selon l'état de l'envoi (plus bas).

Fenêtre de moins de 700 px de haut : la carte se resserre (titre 42, chiffres 36, courbe 76 px, boutons 56).

## Téléphone couché (R2)

Même condition que les autres écrans : `(pointer: coarse) and (orientation: landscape) and (max-height: 600px)`. Plein écran, sans défilement, zones sûres respectées.

- En-tête : « BILAN » et le nom de la séance (28 px) ; à droite durée, distance, D+.
- À gauche (environ 59 %) : la courbe, puis la barre de temps par zone et sa légende (la zone la plus longue en gras).
- À droite : 9 tuiles (P moy., NP, TSS, IF, travail, cadence, FC moy., FC max, puis « 3/3 blocs tenus » en séance ou la vitesse moyenne en sortie libre).
- En bas, sur toute la largeur : le nom de l'activité, « Ne pas envoyer », Continuer, le bouton Strava avec « 30 s ». « Terminer » perd sa suite (« , retour à l'accueil ») et le FIT n'apparaît qu'une fois l'envoi réglé.

## Points de la sortie

Depuis le 4 décembre 2026 ([progression.md](progression.md)). Un instant après l'ouverture, une sortie à vélo qui compte ajoute ses points : à partir de 1 100 px de large, une **colonne à droite** de la carte, qui s'élargit à 1 160 px ; en dessous, un **bandeau** au-dessus des actions et son « Détail ». Le récapitulatif ne les calcule pas : il leur réserve un emplacement (`showProgress`, [`src/ui/progress/recap-progress.ts`](../../src/ui/progress/recap-progress.ts)). L'aperçu `?recap` ne les montre pas.

## Envoi à Strava

| État | Quand | Actions |
|---|---|---|
| `countdown` | Strava connecté | Bouton orange « Envoyer à Strava » + « envoi seul dans 30 s » et une barre qui se vide (« envoi à l'arrêt » tant qu'on pédale) ; nom ; « Ne pas envoyer » ; FIT ; Continuer. |
| `manual` | Strava à connecter ou clé du propriétaire à saisir (il faut un geste pour ouvrir la fenêtre), ou compte à rebours suspendu | Le même bouton sans compte à rebours (« Connecter Strava et envoyer » si besoin). |
| `sending` | Envoi parti | Bouton « Envoi… » inactif. |
| `sent` | Strava a reçu le fichier | « Envoyée sur Strava à 18:43 » et le nom ; « View on Strava » (formule imposée par les règles de marque, en gras) si Strava donne le lien ; Continuer ; Terminer ; FIT. |
| `error` | Échec, sortie gardée en mémoire | Message, bouton « Réessayer ». |
| `none` | Pas de relais Strava (build statique), ou Strava a refusé le fichier | Continuer, Terminer, FIT ; le message d'échec s'il y en a un. |

- Nom proposé : « Ma Moulinette - » puis la séance, ou le parcours. Il est modifiable avant l'envoi.
- « Continuer à rouler » devient « **Reprendre la sortie** » quand la sortie a été arrêtée ; « **Terminer, retour à l'accueil** » est alors proposé dans tous les états (sinon, fermer obligerait à relancer la sortie).
- L'identifiant externe (`mamoulinette-<début>`) évite un doublon chez Strava si l'envoi est refait depuis le menu.

## Renvoi à la plateforme de la séance

Une séance **importée de TrainingPeaks ou de Final Surge** (bibliothèque, `source.provider`) repart chez sa plateforme une fois roulée. Code : [`src/app/plan-return.ts`](../../src/app/plan-return.ts) ; détails de chaque plateforme dans [integrations/trainingpeaks.md](../integrations/trainingpeaks.md) et [integrations/final-surge.md](../integrations/final-surge.md).

| Décision (2026-11-25) | Pourquoi |
|---|---|
| **Menée au bout** : envoi automatique, sans compte à rebours ni geste, dès la fin du dernier palier, même si le récapitulatif ne s'ouvre pas (hors de l'écran Sortie). | Une fois complétée, la séance repart chez le coach sans que le cycliste y pense. Rien à renommer : la plateforme garde le nom de sa séance. |
| **Arrêtée avant la fin** : rien ne part seul, la pastille propose « Envoyer à TrainingPeaks ». | Un essai avorté (trainer, mauvaise séance) ne doit pas remplir le calendrier du coach. |
| **Roulée le jour prévu** : posée sur la séance planifiée (TrainingPeaks), qui devient réalisée. Un autre jour : nouvelle séance de ce jour. | Comme un dépôt de fichier chez TrainingPeaks : on ne déplace pas la séance prévue. |
| Une fois par départ de séance ; la sortie est prise (FIT) à la fin de la séance, indépendamment de l'envoi Strava. | Pas de doublon si le cycliste reprend puis s'arrête ; l'envoi à Strava, qui vide l'export, ne la consomme pas. |
| Séance de groupe : jamais renvoyée. | Ce n'est pas la séance planifiée du cycliste, même si son choix de l'accueil en est une. |

**Pastille** dans l'en-tête : à droite du titre (avant « blocs tenus ») sur grand écran, entre le titre et la durée sur téléphone.

| État | Pastille |
|---|---|
| `offer` | Bouton « Envoyer à TrainingPeaks » (contour) |
| `sending` | « Envoi à TrainingPeaks… » |
| `sent` | « Réalisée sur TrainingPeaks » (posée sur la séance) ou « Envoyée à Final Surge », en vert, sans action |
| `error` | Bouton rouge « Réessayer l'envoi à … » ; la raison en info-bulle et dans le nom accessible |
| `none` | Absente (séance de l'éditeur, modèle livré, sortie libre) |

Limite connue : fermer le récapitulatif (Continuer, reprise du pédalage) abandonne un envoi seulement proposé (`offer`). Le renvoi à la plateforme de la séance reste pris à la fin de la séance : il ne contient pas la suite.

## Données

| Affiché | Calcul (`recap-model.ts`) |
|---|---|
| Durée | temps hors pauses de l'enregistrement |
| Distance, D+ | écart des distances, somme des montées des altitudes enregistrées |
| P moy., travail | moyenne et somme des puissances à 1 Hz (une seconde sans mesure compte 0 W) |
| NP, IF, TSS | moyenne glissante sur 30 s à la puissance 4 ; IF = NP / FTP ; TSS = durée × NP × IF / (FTP × 3600) × 100 |
| FC, cadence | moyennes (cadence en pédalant seulement), FC max |
| Temps par zone | puissance mesurée, bornes de `zoneOf` |
| Blocs tenus | paliers d'effort (au moins le tempo, ni échauffement, ni récupération, ni retour au calme) roulés sur au moins 90 % de leur durée, à au moins 95 % de la consigne en moyenne, les 5 premières secondes écartées (montée du trainer) |
| Courbe | 240 points au plus ; la consigne et le palier sont notés dans chaque échantillon de l'enregistrement (`targetW`, `stepIndex`, absents du FIT) |

## Style

| Jeton | Clair | Sombre |
|---|---|---|
| `--rc-fg` | `#14171A` | `#FFFFFF` |
| `--rc-muted` | `#4F5865` | `#D3DCE8` |
| `--rc-ok` | `#23733A` | `#5BE3C9` |
| `--rc-card` | `rgb(255 255 255 / .94)` | `rgb(24 30 40 / .78)` |
| `--rc-page` (téléphone) | `#F4EDE3` | dégradé `#15263F` → `#0B1422` |
| `--rc-line` (puissance) | `#14171A`, liseré blanc | `#FFFFFF`, liseré `#0B1422` |
| `--rc-strava` | `#FC5200` | `#FC5200` |
| `--hz1` … `--hz6` | `#C4CDD8` `#2E9BFF` `#1FE07F` `#FFD60A` `#FF7A1A` `#FF2D55` | les mêmes |

Typographie : Barlow Condensed 700 pour les chiffres et le titre, Barlow 500 à 700 pour le reste ; rien sous 12 px sur téléphone.

## À faire

- Vérifier sur de vrais téléphones (iPhone 13, Pixel 9) : mesuré en émulation seulement.
- Prévenir si l'envoi échoue après la fermeture du récapitulatif (aujourd'hui : journal et bouton « Réessayer l'envoi à Strava » du menu).
- Renvoi à la plateforme : le garder proposé après la fermeture du récapitulatif (menu de la sortie), et montrer la raison d'un échec sur téléphone (aujourd'hui en info-bulle seulement).
- Choisir le comportement d'envoi automatique par destination quand d'autres plateformes seront branchées ([integrations.md](../integrations.md), question 4).

## Course à pied

Une course arrêtée ouvre le même récapitulatif, en allure : « Course terminée », allure moyenne et dénivelé à la place de la puissance et du TSS, courbe de vitesse en couleur de zone d'allure, zones d'allure, « Reprendre la course ». Le fichier FIT est une course virtuelle. Détails : [course-a-pied.md](course-a-pied.md#récapitulatif-et-export).
