# Motivation et gamification

Référence du sujet, ouverte le 3 décembre 2026. **Rien n'est codé.** Le barème et les défis sont validés ; le nom des points reste à choisir.

## Décisions

| Date | Décision |
|---|---|
| 2026-12-03 | Les quatre envies comptent : **battre ses temps, tenir son plan, explorer, rouler à plusieurs**. |
| 2026-12-03 | **Des points et des niveaux**, qui **débloquent des objets** (la première proposition les écartait). |
| 2026-12-03 | **Des défis cachés** (exemple : l'Everest). |
| 2026-12-03 | **Tout le monde part de zéro** : aucune reprise des sorties passées. |
| 2026-12-03 | Cible : **10 coureurs aujourd'hui, 100 bientôt**. |
| 2026-12-03 | La **revue Strava** pour dépasser 10 athlètes est **déjà demandée** ; réponse attendue. |
| 2026-12-03 | **Barème, courbe des niveaux et défis cachés validés.** |

## Point de départ

**Ce qui motive déjà** : les décors et les vraies routes (Alpe d'Huez, Mont-Tremblant, GP de Montréal), le vélodrome un jour d'arrivée, la route arc-en-ciel, Noël ; la séance de groupe, le suivi, l'aspiration ; en séance, les arches des paliers et les « blocs tenus ».

**Ce qui manque : l'application n'a aucune mémoire.** L'enregistrement d'une sortie sert au récapitulatif et à l'export, puis disparaît. Tout ce qui suit dépend d'un **carnet des sorties**. Puisqu'on part de zéro, chaque sortie roulée avant lui est perdue pour la progression : il passe en premier.

## Principes

1. **Les points récompensent l'effort utile, la régularité et la découverte**, pas le temps passé.
2. **La semaine, pas le jour.** Aucune série quotidienne : le repos fait partie de l'entraînement.
3. **Rien ne se perd.** Les points n'expirent pas, un niveau ne redescend pas, un objet gagné reste.
4. **Les objets sont décoratifs.** Aucun n'avantage la physique, sinon les temps ne se comparent plus (l'[analyse](../analyse-technique.md) envisageait vélos et roues comme levier : on y renonce).
5. **Que du vrai** : puissance mesurée, route réellement roulée.
6. **Pendant l'effort, une information à la fois**, courte, jamais de fenêtre.
7. **Aucun défi ne pousse au danger** : rien sur la fréquence cardiaque, rien qui demande de rouler tous les jours, les très grands cumuls ne se font jamais d'une traite.

## Les quatre envies

| Envie | Pendant la sortie | Sur la durée | Objets typiques |
|---|---|---|---|
| Battre ses temps | Fantôme, temps intermédiaires, record en vue | Records de puissance et de route | Casques, roues |
| Tenir son plan | Bloc tenu : l'arche suivante s'allume | Objectif de la semaine, semaines d'affilée | Chaussures, chaussettes, gants |
| Explorer | Prochain tampon, prochain sommet | Carnet de routes, montagnes cumulées | Cadres et tenues propres à chaque lieu |
| Rouler à plusieurs | Encouragement, abri, peloton | Défi collectif, classements de la semaine | Maillots d'équipier |

## Points et niveaux

### Barème

| Ce qui rapporte | Points |
|---|---|
| Effort, rapporté à la FTP (une heure à la FTP = 100) | Plein tarif jusqu'à **150 par jour**, au quart au-delà |
| Séance planifiée faite le jour prévu | +40 |
| Tous les blocs d'une séance tenus | +20 |
| Objectif de la semaine atteint | +100 |
| Record personnel (puissance ou route) | +25, trois par sortie au plus, à partir de la 4ᵉ sortie |
| Parcours bouclé pour la première fois | +50 |
| Dix minutes en groupe ou en suivi | +30, une fois par jour |
| Défi réussi | 50, 150 ou 500 selon la rareté |

L'effort rapporté à la FTP met un coureur léger et un coureur puissant à égalité. Le plafond du jour protège le repos et limite l'intérêt de déclarer une FTP trop basse. Une récupération prévue au plan rapporte autant de bonus qu'un fractionné.

### Courbe des niveaux

Passer du niveau *n* au suivant coûte `100 + 30 × (n − 1)` points. Avec environ 300 points par semaine (trois à quatre heures de selle, l'objectif atteint, quelques bonus) :

| Niveau | Points cumulés | Atteint après environ |
|---|---|---|
| 2 | 100 | une ou deux sorties |
| 5 | 580 | 2 semaines |
| 10 | 1 980 | 7 semaines |
| 20 | 7 030 | 5 à 6 mois |
| 30 | 15 080 | 1 an |
| 50 | 40 180 | 2 ans et demi |

## Objets débloquables

### Ce que le coureur 3D permet

| Famille | Exemples | Travail |
|---|---|---|
| **Couleurs et finitions** | Maillot, cuissard, casque, verres, chaussures, chaussettes, gants, cadre, guidoline, selle, pneus ; mat, métal, chrome, or | Très faible : l'avatar et le vélo ont déjà leurs zones recolorables ([`asset-contract.ts`](../../src/render/core/asset-contract.ts)) |
| **Motifs** | Pois, bandes, dégradés | Moyen : un motif à ajouter à la matière |
| **Objets et effets** | Roues à jantes hautes, casque profilé, bidons, bonnet de Noël, traînée de lumière | Moyen à fort, objet par objet |

### Comment on les gagne

- **À chaque niveau, une pièce au choix parmi trois** : le cycliste compose sa tenue.
- **Tous les cinq niveaux, une pièce plus rare** (motif, finition métal, objet).
- **Les défis donnent des pièces exclusives**, introuvables autrement : une tenue raconte une histoire.
- Un **Vestiaire** montre le coureur et ce qu'il porte, sur un seul écran.
- **Les autres doivent voir la tenue.** Aujourd'hui leur couleur dépend de leur place dans la salle : il faudra l'envoyer à leur arrivée. Sans cela, un objet rare ne vaut presque rien.

## Défis

- **Visibles** : avec leur barre d'avancement (boucler chaque parcours, 100, 500, 1 000 km, paliers de records).
- **Cachés** : une case « ? » et une énigme. Pour les cumuls, un indice apparaît à mi-chemin. La découverte est la récompense : un écran à elle à la fin de la sortie, puis la pièce au Vestiaire.

### Défis cachés

**Montagnes** (dénivelé cumulé depuis le début ; ascenseur et téléphérique exclus)

| Défi | Condition | Pièce |
|---|---|---|
| Mont Royal | 233 m | Chaussettes érable |
| Mont Blanc | 4 806 m | Chaussures blanc neige |
| Kilimandjaro | 5 895 m | Verres ambrés |
| **Everest** | 8 848 m, soit environ huit montées de l'Alpe d'Huez | Casque blanc et or |
| Olympus Mons | 21 900 m | Cadre rouge de Mars |

**Lieux**

| Défi | Condition | Pièce |
|---|---|---|
| L'Enfer du Nord | 100 tours cumulés au vélodrome | Tenue brique |
| Sans les câbles | Monter l'Alpe puis la redescendre à vélo | Chaussettes edelweiss |
| Liftier | 10 trajets dans l'ascenseur céleste | Casque chrome |
| Chasseur d'arc-en-ciel | 5 fois la route arc-en-ciel en entier | Traînée de lumière |
| Tournée du mont Royal | 5 tours du GP de Montréal dans la même sortie | Cadre bleu nuit |
| Tour du propriétaire | Les sept parcours bouclés | Cadre aux sept couleurs |

**Façon de rouler**

| Défi | Condition | Pièce |
|---|---|---|
| **La Moulinette** | 5 minutes d'affilée au-dessus de 100 tours par minute | Maillot signature |
| Métronome | 10 minutes à puissance constante (moyenne sur 30 s à ±3 %), ERG désengagé | Verres miroir |
| Plein vent | 60 km/h dans une descente | Casque profilé |
| Montée en puissance | Une montée finie plus fort qu'elle n'a commencé | Gants |
| π | Arrêter une sortie entre 31,40 et 31,42 km | Maillot π |

**Calendrier**

| Défi | Condition | Pièce |
|---|---|---|
| L'aube | Partir avant 6 h | Selle aurore |
| Lutin | Rouler un 25 décembre | Bonnet de Noël |
| Réveillon | Rouler un 31 décembre | Tenue pailletée |
| Quatre saisons | Rouler à chaque saison d'une même année | Cadre automne |
| Bissextile | Rouler un 29 février (le prochain en 2028) | Cadre or |

**À plusieurs**

| Défi | Condition | Pièce |
|---|---|---|
| Porteur d'eau | Abriter un autre coureur 10 minutes dans sa roue | Bidon doré |
| Capitaine | Mener une séance de groupe à quatre ou plus | Brassard |
| Peloton | Rouler à huit au même endroit | Maillot peloton |
| La chasse | Rattraper un coureur parti à plus de 500 m | Roues rouges |

**S'entraîner**

| Défi | Condition | Pièce |
|---|---|---|
| Parole tenue | 4 séances planifiées de suite, au jour dit | Chaussures vertes |
| Sage comme une image | Une récupération sans quitter les zones 1 et 2 | Chaussettes zen |
| Sans faute | Tous les blocs tenus sur au moins cinq efforts | Gants dorés |
| Le retour | Reprendre après trois semaines d'arrêt | Maillot « Revoilà » |
| Carré d'as | Records de 5 s, 1, 5 et 20 minutes dans le même mois | Casque noir et or |

## La sortie et la semaine

- **Fantôme** : ton meilleur passage sur une montée ou un tour, en coureur translucide, avec l'écart. La physique est déterministe et la vue sait déjà dessiner d'autres coureurs. Sans passage précédent, un meneur d'allure à un % de FTP choisi. Sortie libre seulement.
- **Temps intermédiaires** : un par virage de l'Alpe, par tour au vélodrome, au sommet du col.
- **Récapitulatif** ([recap.md](recap.md)) : les points gagnés, un éventuel niveau, **trois faits marquants au plus**. Records comptés sur 90 jours et depuis toujours. Un jour sans exploit reçoit un fait simple et juste.
- **Semaine** : un objectif choisi (sorties ou durée) ou, avec des séances planifiées, **le plan lui-même** ; semaines d'affilée, avec une semaine de grâce par mois.

## Passer à 100 coureurs

### Au-delà de 10 athlètes

L'application Strava est limitée à **10 athlètes** et le compte se crée **par Strava seulement**. La revue pour le palier 9 999 est **demandée** ; Strava ne donne pas de délai ([integrations.md](../integrations.md), « Devenir partenaire »). Ce qui reste de notre côté, au 3 décembre 2026 :

- **Webhook de désautorisation** (les conditions exigent d'effacer les données) : absent du serveur.
- **Suppression de compte** : absente du serveur.
- **Politique de confidentialité** : encore notée « à écrire » dans la documentation.

En secours si la réponse tarde : un second moyen de connexion (e-mail, Google ou Apple), que la table `identities` permet déjà. Il donnerait un compte, pas l'envoi vers Strava.

### Ce que 100 coureurs rendent intéressant

- **Classements de la semaine** par route, remis à zéro le lundi pour que les nouveaux aient leur chance, par catégorie de W/kg.
- **Classement du progrès** (écart à son propre record) : tout le monde peut le gagner.
- **Défi collectif du mois** : le dénivelé cumulé de tous.
- **« Allez ! »** envoyé à un coureur en ligne ; fantôme d'un ami qui l'autorise.
- Le niveau affiché à côté du nom. Pas de classement général aux points : il retomberait sur le temps passé.

## Ce qui compte comme un exploit

- Puissance **mesurée** seulement ; le trainer simulé est exclu.
- Chronos **en solo** : le groupe impose son allure et l'aspiration retire jusqu'à 35 % de traînée.
- La masse est gardée avec chaque temps, puisqu'elle le change.
- Le serveur écarte les valeurs invraisemblables avant de les classer.
- Vélo et course à pied ont des carnets séparés ; la course viendra avec sa mise à disposition.

## Ce qu'on ne fait pas

Série quotidienne, monnaie et boutique, avantage physique à débloquer, notifications insistantes.

## Lots proposés

| Lot | Contenu | Ce que le cycliste y gagne | Taille |
|---|---|---|---|
| 0 | **Accompagner la revue Strava** (demandée) : webhook de désautorisation, suppression de compte, politique de confidentialité | Les amis peuvent entrer, et effacer leurs données | S à M |
| 1 | **Carnet, points, niveaux, faits marquants** | Chaque sortie compte | L |
| 2 | **Vestiaire** (couleurs et finitions), **première série de défis cachés**, tenue vue par les autres | Quelque chose à gagner et à montrer | M à L |
| 3 | **Objectif de la semaine**, plan compris (s'appuie sur les séances datées de la PR #124) | Une raison de monter sur le vélo | S à M |
| 4 | **Chronos et fantôme** (Alpe et Col des Érables d'abord) | Un adversaire à sa mesure | L |
| 5 | **Classements, défi collectif, encouragements** | Rouler avec les autres, même décalé | L |
| 6 | **Motifs, objets modelés, effets** | Des pièces qui se voient de loin | selon l'objet |

## Esquisse technique

- `src/domain/progress/` : résumé d'une sortie, meilleures puissances, points, niveaux, règles de la semaine, chronos. Pur et testé.
- **Un fichier par défi**, comme le catalogue des nouveautés. Les conditions voyagent avec le code : un curieux peut les lire, sans gravité à cette échelle.
- **Carnet** tenu au fil de la sortie (il survit alors à une page fermée), local puis envoyé au compte. Plutôt **une table dédiée** que la synchronisation actuelle, limitée à 1 000 éléments par compte et qui ne permet pas de classer.
- **Tenue** : identifiants des pièces envoyés à l'arrivée dans la salle (nouvelle version du protocole) ; le portrait du coureur la reprend.
- `src/ui/progress/` chargé à la demande (budget de lancement presque au plafond) ; un module dans `src/composition/`.
- Chaque lot : scénarios sur les cinq profils et une entrée de nouveauté.

## Nom des points (à choisir)

| Nom | À l'écran | Pour | Contre |
|---|---|---|---|
| **Grains** (recommandé) | « +85 grains » | Le moulin de Ma Moulinette moud l'effort ; court ; icône simple | Le lien se comprend à la première explication |
| Rayons | « +85 rayons » | La roue et le soleil ; lumineux | Moins lié à la marque |
| Moulinets | « +85 moulinets » | Sonne comme la marque | Long, proche du nom de l'application |
| Gouttes | « +85 gouttes » | La sueur : l'effort se comprend seul | Évoque aussi le bidon, peu précieux |
| Pignons | « +85 pignons » | Belle icône de jeton | Se confond avec les vitesses virtuelles |
| Pépites | « +85 pépites » | Évoque le trésor | Rien du vélo |

Écartés : « tours » (déjà ceux du vélodrome et de la cadence), « watts » (la puissance).

Avec les grains, les paliers peuvent porter un titre : Apprenti (1), Meunier (10), Maître meunier (20), Grand meunier (30), Légende du moulin (50).
