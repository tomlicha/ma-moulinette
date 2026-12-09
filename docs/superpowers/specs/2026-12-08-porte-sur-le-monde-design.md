# La porte du garage donne sur le vrai monde

Spécification du 8 décembre 2026. Reprend le passage du garage à la route de [2026-12-08-garage-vers-sortie-design.md](2026-12-08-garage-vers-sortie-design.md) (PR #151), dont tout le reste tient : déroulé, départ au premier coup de pédale, « Annuler », ami rejoint depuis la porte, chemin sans trajet.

## Pourquoi

Avec la PR #151, la porte s'ouvre sur un dehors générique : ciel bleu clair fixe, pelouse, quatre arbres, allée de sable (`garage-outside.ts`), le même pour tous les mondes. Sous le blanc, l'écran passe sur la route, qui a son ciel, son relief, son heure (route arc-en-ciel de nuit, Vélodrome en salle, Alpe, Montréal, Tremblant). Quand la lumière redescend, l'œil compare la porte et la route : **on voit le saut**. Tom veut un passage **absolument sans couture**, quel que soit le monde choisi.

## Objectifs, non-objectifs, anti-objectifs

- **Objectif** : par la porte levée, on voit **le vrai monde du départ**, en direct, en relief, sous sa lumière, depuis la caméra du garage. Quand la caméra franchit la porte, il n'y a plus de garage : on est sur la route, la sortie lancée. Aucune image ne change de nature à aucun moment.
- **Objectif** : vrai pour chaque départ : chaque monde, chaque parcours, chaque point de départ, et derrière un ami.
- **Non-objectif** : le retour de la sortie vers le garage, inchangé.
- **Non-objectif** : un garage modélisé dans chaque monde (approche B de la première spec, toujours écartée).
- **Anti-objectif** : un flash blanc, un fondu entre deux décors, un saut de cadrage, une image figée, un personnage qui change de pose ou de place au passage. Chacun de ces défauts est un échec, même si le reste marche.
- **Anti-objectif** : garder le garage en mémoire pendant la sortie. Il est libéré juste après le passage, comme aujourd'hui.

## Approches

| | Approche | Ce qu'elle coûte | Retenue ? |
|---|---|---|---|
| A | **La vraie route en direct par la porte.** Le canevas de la route passe sous celui du garage ; l'ouverture de la porte est transparente ; la caméra de la route recopie à chaque image celle du garage, ramenée au point de départ dans le monde. | Les deux scènes se dessinent ensemble pendant le départ (quelques secondes, plus l'attente du coup de pédale). À mesurer sur téléphone. | **Oui** (Tom, 8/12) |
| B | Une photo du vrai départ, prise une fois le monde prêt, posée en fond dans l'ouverture. | Léger : une image. Mais plate : le relief ne bouge pas pendant la marche vers la porte. | Non. Gardée comme repli possible si A ne tient pas sur un appareil. |
| C | Un dehors peint à la main par monde, blanc gardé. | Aucun coût en sortie. Ressemble sans être pareil : un petit saut reste. | Non : contraire à « absolument sans couture ». |

## Le déroulé

1. **« Rouler »** : comme dans la PR #151, il décroche le vélo et va vers la porte ; la construction du monde est pressée. **La porte reste fermée tant que le monde n'est pas prêt** (construit, compilé, préchauffé : `whenPrepared`). Il attend devant la porte fermée, pied à terre ; la ligne d'attente dit « Le monde se prépare… » au-delà de 8 s, « Annuler » reste offert.
2. **Le monde est prêt** : le canevas de la route est mis sous celui du garage, déjà dessiné à la pose voulue (voir « Les deux caméras »), puis **la porte se lève**. Par l'ouverture, on voit la route du départ, en direct : son ciel, son relief, sa lumière, les autres coureurs qui passent.
3. **Il attend le premier coup de pédale**, tourné vers dehors (« Pédale pour partir »), comme dans la PR #151.
4. **Premier coup de pédale** : il part. La caméra du garage le suit et converge vers la poursuite de la route (`chaseFrame`, déjà là). La caméra de la route recopie la même pose dans le monde.
5. **Le personnage passe le seuil** (décision de Tom, 8/12) : dès qu'il est tout entier dehors, **l'avatar de la route prend le relais**, à la même place, dans la même pose (pédalage, angle de manivelle), dessiné et éclairé par le monde, avec son ombre ; le personnage du garage est caché. Comme quelqu'un qui sort d'un garage éclairé dans la nuit : la lumière change au seuil, comme en vrai. Jusqu'au passage, l'avatar de la route suit l'animation du départ (position, cap, pose), sans que la sortie avance.
6. **Le passage** : un instant plus tard, quand la caméra franchit le plan de la porte, le canevas du garage cesse d'être montré. Ce qu'on voit est **déjà** l'image de la route. Dans la même image : l'écran passe sur Sortie, `startRide()` et le chrono démarrent, la caméra de la route reprend sa poursuite normale. Le garage est libéré.
7. **L'interface** : les boutons de l'accueil s'effacent dès le départ (étape 4) ; le HUD de la sortie apparaît en fondu après le passage. Seule l'interface bouge, jamais l'image.

Il n'y a plus de calque blanc sur ce chemin. Le dehors générique (`GarageOutside`) ne sert plus pendant un départ.

## Les deux caméras

- Une transformation rigide (translation + rotation autour de la verticale) relie le garage au monde : **la place du personnage au moment du passage (étape 6), et son cap, correspondent au point 0 du trajet et au cap de la route** (ou au point figé derrière l'ami). Le seuil de la porte se trouve donc environ `CHASE_BACK_M` avant le point 0 sur la route : ni recul de l'avatar, ni compteur faux au démarrage (choix de Claude). Le trajet du garage étant joué d'avance, cette place est connue avant que la porte se lève. Hauteur : le sol du garage correspond à la surface de la route au point 0 (`departurePose` calcule déjà ces hauteurs).
- À chaque image du départ, la caméra de la route reçoit la pose de la caméra du garage passée par cette transformation : même position, même visée, **même champ** (le champ du garage, 36°, converge déjà vers celui de la poursuite pendant `chase`), même rapport largeur/hauteur. Les deux canevas ont exactement la même taille à l'écran pendant le départ.
- Au passage, la caméra de la route est donc exactement sur sa pose de poursuite : elle la garde, sans glisser (`snapCamera` sans saut).
- **L'avatar de la route** : caché tant que le personnage est dans le garage ; il prend le relais au seuil (étape 5).

## La porte transparente

- Le canevas du garage est dessiné avec transparence. Pendant un départ, l'ouverture de la porte laisse voir ce qui est dessous : seuls la pièce, le personnage, le vélo, le trainer vide et la porte qui se lève restent opaques.
- Le dehors générique (sol de sable, ciel, pelouse, arbres) est retiré de la scène pendant un départ. La lumière du garage ne change pas.
- Choix de Claude : le monde de nuit (route arc-en-ciel) ou en salle (Vélodrome) se voit tel quel par la porte, alors que le garage reste éclairé de jour. C'est vrai, et donc sans couture ; on ne rejoue pas l'éclairage du garage par monde.

## Les amis à la porte

Aujourd'hui, quand un ami roule, la porte est levée à l'accueil et on le voit sur son trainer dehors, devant le décor générique. **À l'accueil, rien ne change** : décor générique, ami sur son trainer, le monde ne se dessine pas (décision de Tom, 8/12).

- **Au toucher de « Rouler » ou d'un ami, si la porte est levée, elle redescend**, puis se relève sur le vrai monde quand il est prêt (étape 2). Le décor générique et l'ami sur son trainer partent avec la porte fermée. Un geste, jamais une coupure.
- **Derrière un ami** (choix de Claude) : sa position est **figée quand la porte se lève** ; l'ancrage garage → monde est pris là, derrière lui. Par la porte, on le voit sur la route, devant. Au passage, la sortie part de ce point figé, et le suivi collé de la sortie de groupe rattrape l'écart ensuite. Plus de relecture de la position au moment du passage (règle de la PR #151 remplacée).

## Repli

- **Mouvements réduits, rendu logiciel (donc la CI), ancien menu** : le chemin sans trajet de la PR #151 reste (attendre le monde, fondu par le blanc).
- **Appareil qui ne tient pas les deux scènes** (choix de Claude) : il garde le départ **animé** de la PR #151 tel quel (marche, porte sur le décor générique, blanc). Le décider : une fois le monde prêt, **la porte encore fermée**, les deux scènes se dessinent ensemble un court moment (environ 0,5 s) ; si les images y sont trop lentes, repli, sinon la porte se lève sur le monde. Le seuil chiffré sort de la mesure (étape 1 du plan), `docs/performance.md` n'en fixant aucun. La photo du départ (approche B) reste en réserve, pas construite.
- **Échec du monde** : comme aujourd'hui, l'écran Sortie montre l'erreur.
- **« Annuler »** avant le passage : la porte se referme, le canevas de la route est caché, la construction repasse en fond.

## Contraintes

- Couches ([docs/architecture.md](../../architecture.md)), rien dans `main.ts`. La transformation garage → monde et la détection du passage sont des fonctions pures testées (`src/domain/garage/` ou `src/render/garage/garage-camera.ts`, sans three.js). Le relais reste `GarageDeparture` (`src/app/`), étendu : porte levée à `worldReady`, passage au lieu du blanc.
- Les deux canevas existent déjà (`#garage-canvas` dans l'accueil, `#view` dans la Sortie). Pendant un départ, le canevas de la route doit être visible et dessiné sous le garage sans que la section Sortie (HUD, boutons) apparaisse : à régler dans la vue et la composition, pas en déplaçant l'élément `canvas` dans le DOM si ça recrée le contexte graphique.
- La vue de la route ne dessine aujourd'hui que dans la section Sortie : elle doit accepter de dessiner pendant l'accueil, sur commande, avec la pose imposée, sans avancer la sortie (pas de chrono, pas de distance).
- Mémoire : rien de neuf (les deux moteurs coexistent déjà pendant l'accueil). Le garage est libéré après le passage.
- Budget de lancement (165 Kio) : le code du départ reste chargé à part.
- Cinq profils : en CI, le garage est en rendu dégradé, c'est le chemin de repli qui y passe. Le passage en direct, le raccord des caméras et la fluidité se vérifient sur l'appareil (Pixel 9, iPhone 13, iPad, ordinateur), sur **chaque monde** : à dire dans la PR.
- iPhone bord à bord : les deux canevas couvrent tout l'écran, encoche comprise.
- Nouveauté : l'entrée de la PR #151 (`2026-12-08-garage-vers-route.ts`) est ajustée si son texte ne dit plus vrai (pas de nouvelle entrée : même fonction, pas encore livrée).

## Plan suggéré

1. **Mesure d'abord (jetable)** : faire dessiner les deux scènes ensemble pendant un départ, sur Pixel 9 et iPhone 13 (Tom), avec le banc `tools/perf`. Le reste du plan attend ce résultat. S'il faut, réduire la définition de l'une des deux pendant le départ. Le résultat fixe le seuil du repli.
2. Transformation garage → monde et détection du passage, purs, testés.
3. `RideView` : dessiner sur commande à une pose imposée, avatar caché, pendant l'accueil ; reprise de la poursuite sans glisser.
4. `GarageView` : canevas transparent, dehors retiré pendant le départ, ouverture laissant voir dessous.
5. `GarageDeparture` : porte levée à `worldReady`, passage au lieu du blanc, Annuler, repli.
6. Composition et interface : superposer les canevas, effacer l'accueil, HUD en fondu.
7. Scénario e2e (chemin de repli en CI), entrée de nouveauté revue, PR.

## Laissé au constructeur

- Comment superposer les deux canevas (ordre, positionnement) sans recréer de contexte graphique.
- Comment rendre l'ouverture transparente (fond transparent et rien derrière la porte, ou masque).
- La synchronisation image par image des deux moteurs (même horloge d'animation, l'un après l'autre dans la même image).
- Le moment exact du passage (plan de la porte franchi par la caméra, ou par le personnage).
