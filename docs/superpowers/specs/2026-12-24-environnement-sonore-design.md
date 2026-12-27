# L'environnement sonore

Demande de Tom, 24 décembre 2026 : « travailler sur l'environnement sonore de l'application au complet, exemple bruit du pneu contre la route, personne nous dépassant, ville, etc. » L'application est muette jusqu'ici.

## But

Se sentir dehors : son vélo, ceux qui doublent, l'endroit où l'on est.

**Hypothèse de tout le mixage (Tom) : la plupart des cyclistes écoutent déjà quelque chose** (musique, podcast, vidéo). Il n'y a donc **qu'un seul mixage**, fait pour vivre sous une musique, et **aucun réglage « avec ma musique »**.

## Ce que cette hypothèse impose

- **Ce qui apporte une information passe devant** : un coureur qui arrive, le sol qui change. Un bruit constant s'efface.
- **Rien ne coupe ni ne baisse la musique** d'une autre application. Sur iPhone et iPad, la session audio est demandée en `ambient` quand le navigateur le permet.
- **Rien de musical** chez nous : pas de note tenue, pas de rythme, pas de mélodie qui jurerait avec un morceau.
- **Un fond diffus et délicat** (Tom, 26 décembre) : rien ne ressort ni ne claque. Le pédalage reste sous les lieux. Ces sons étaient ensuite trop faibles : en sortie, pédalage, pavés, coureurs et lieux sont remontés ensemble de 9,5 dB (`RideBus`), sans changer leur équilibre ; le garage ne change pas. Un limiteur empêche toute saturation.
- **Aucun choc dans une boucle** (Tom, 26 décembre : un « clong » sourd revenait). Un claquement de la prise revenait à chaque tour du pédalage ; la boucle est refaite de deux passages réguliers, et `tools/audio/pedal.sh` échoue si une tranche jaillit du fond.
- **Pas de bruit blanc** (le pneu et l'air d'alors, retirés depuis) : le lendemain, Tom entendait encore un souffle trop présent. C'était le pneu, 13 dB au-dessus du grain du sol. Les souffles continus sont baissés : le pneu de 12 dB (à hauteur du grain), le vent dans les arbres de 10, la rumeur de la ville de 6, l'eau de 4. Seul à 30 km/h, la route passe de −33 à −42 dB ; un coureur qui passe et les pavés gardent presque leur niveau.

- **Un pédalier et une roue libre** (Tom, 26 décembre). Le « murmure de chaîne » essayé avant n'était que le souffle de fond d'une roue libre, la chaîne perdue au filtrage : « un genre de vent ». Le pédalage est maintenant un vrai pédalier, doux mais net (« diffus ne veut pas dire brouillon ») et bas ; la roue libre, reconnue par Tom, sonne quand les jambes s'arrêtent et que le vélo roule. Le coureur qui passe, « bien trop intense », perd 12 dB ; le clic des chaussures est un « clac » franc dans les médiums, qui meurt en un quart de seconde (une serrure de valise façonnée à l'image d'un vrai clip). Ce paragraphe remplace le choix du « pédalage réel » ci-dessous.

## Les sons

| Étape | Son | Règle |
|---|---|---|
| **1** | Le pédalage | Un vrai pédalier, doux mais net, très bas. Il suit les jambes (Tom, 26 décembre : « les bruits ne sont pas corrélés au pédalage ») : il défile avec la cadence et bat à peine à chaque poussée, deux par tour ; la vitesse n'y change rien. Muet dès que la cadence tombe à zéro (sous 15 tr/min), en cabine et à pied ; sans capteur de cadence, les watts disent qu'il pédale, à 80 tr/min |
| **1** | La roue libre | Le cliquet d'une vraie roue, quand les jambes s'arrêtent et que le vélo roule à plus de 1 m/s ; il défile avec la vitesse. Muet en cabine et à pied |
| **1** | Le pneu | Voir « Le pneu » plus bas. Il suit la vitesse, que l'on pédale ou non, et ressort au-dessus du pédalage. Muet à l'arrêt et au pas (sous 1 m/s), en cabine et à pied |
| **1** | Les pavés | Calculés, sur les pavés seulement |
| **1** | Les autres coureurs | Trois au plus. Entendus à moins de 25 m, du côté où la vue 3D les montre, plus sourds derrière. Celui dont l'écart change s'entend bien plus que celui qui reste à côté |
| **2** | Ville, forêt, eau | Voir « Les lieux » plus bas. En ville, une rumeur lointaine : aucune voiture proche, puisqu'on n'en voit aucune |
| plus tard | Sommet, vélodrome, Route arc-en-ciel et cabines | Muets pour l'instant |
| plus tard | Le pneu sur le gravier | Pour d'éventuels chemins en gravier (Tom, 27 décembre 2026 : « j'aime assez le pneu grain »), plus rapide ou calé sur l'allure. Prise retenue : [freesound 524115](https://freesound.org/s/524115/), CC0, 10 s à partir de 106 s, passe-haut 150 Hz, passe-bas 6 kHz, adoucie par `tools/audio/soften.cjs` |
| **3** | Le garage | Voir « Le garage » plus bas. Porte, pas, vélo décroché, le dehors qui entre |

Chaque étape est une livraison. Ce document fixe l'ensemble ; le plan du même jour couvre l'étape 1.

## Le pédalage (26 décembre 2026)

Jusque-là, seul sur la route, on entendait un pneu, un grain et un vent **calculés** (bruit filtré et petits éclats semés au hasard). Tom : « les sons ne sont pas naturels », et le plus gênant était celui-là, pris pour un bruit mécanique de pédalage. Trois remplacements tirés d'enregistrements lui ont été donnés à écouter ; il a choisi le pédalage réel, « mais très léger ».

- Le pneu, le grain et le vent calculés sont retirés. Le sol ne s'entend donc plus qu'aux pavés, et l'aspiration ne s'entend plus.
- La seule règle qui tombe : « pas de chaîne ni de roue libre du joueur ».
- Le niveau : 12 dB sous l'extrait écouté, environ −48 dB à 30 km/h au volume par défaut (l'ancien son de route : −42).

Après écoute du mix complet, le même jour : « le vent est trop présent ». Le vent dans les arbres et la rumeur de la ville, qui porte elle aussi du vent, baissent encore de 10 dB.

Puis : « le bruit mécanique est trop important », un bruit « bien trop fort » au passage d'un coureur, les vaguelettes « horribles » : « ce doit être un bruit de fond diffus, délicat ». Tout ce qui ressortait est adouci :

- Un coureur qui passe : 15 à 17 dB de moins, un souffle large et sourd ; son grain de transmission est retiré.
- Les vaguelettes : −13 dB. Les oiseaux : −6. Les pavés : −18.
- Le pédalage : −6 dB, et ses claquements aigus filtrés (au-dessus de 4 kHz).
- Le garage (porte, vélo décroché, pas) : −6 à −9 dB.

## Le pneu (27 décembre 2026)

Tom : « j'aimerais accentuer celui du pneu, seulement celui-là ». Il avait été retiré la veille ; il revient seul, sans le grain ni le vent d'alors.

- Écoutés et écartés : trois prises de pneu (« un genre de vent »), deux crépitements tirés de chemins de terre (« ne sonne pas du tout comme un pneu »), deux prises sur route (« presque encore un bruit blanc »), une dynamo et un pneu cranté calculé.
- Retenu : un son **calculé** au même équilibre de fréquences qu'un passage que Tom a désigné dans une vidéo de course (des chiffres seulement, aucun son repris) : autour de 1 kHz, très peu de graves, avec un léger grain (`tyreLoop`, `src/infra/audio/noise.ts`).
- Il remplace, pour le pneu seul, la règle « pas de bruit blanc ».
- Il défile avec la vitesse, plein à 30 km/h, environ 9 dB au-dessus du pédalage (`TyreVoice`). Rien à télécharger.

## Les lieux (étape 2)

**On entend ce qu'on voit** : la vue 3D lit la carte qui sème les arbres, les immeubles, les lacs et la neige (`SurroundingsProbe`), deux fois par seconde.

- **Forêt** : des oiseaux le jour, le vent dans les arbres derrière eux. La nuit et sous la neige, seulement le vent.
- **Ville** (Montréal) : la rumeur d'un quartier. Les villages de l'Alpe et de Mont-Tremblant n'en ont pas.
- **Eau** : des vaguelettes à moins de 140 m d'une rive, de son côté. Un lac gelé se tait.
- En cabine, sur la Route arc-en-ciel et sur la piste du vélodrome : rien.
- Quatre enregistrements CC0 (≈ 1 Mo en tout, `src/assets/sounds/`), chacun téléchargé la première fois qu'on arrive dans son lieu. Ils ne sont pas dans la réserve hors ligne de l'application : sans réseau, un lieu jamais entendu reste muet. Un lieu quitté depuis une minute rend sa mémoire.

## Le garage (étape 3)

**Un bruit y répond toujours à un mouvement qu'on voit**, image par image :

- **La porte** : le rideau grince tant qu'il bouge, cogne au sol, s'arrête plus doucement en haut.
- **Les pas** : un par pied posé, de son côté de la pièce, plus légers quand il piétine. Quatre enregistrements qui ne se suivent jamais deux fois. Des semelles souples, à peine perceptibles (Tom, 26 décembre : trop de talon, puis « trop bruyants ») : sans aigus, attaque fondue, 14 dB sous les premiers pas.
- **Le vélo décroché** de son support, au départ.
- **Les chaussures qui se clipsent** (Tom, 26 décembre) : un pied quand la jambe passée par-dessus la selle se pose sur sa pédale, l'autre quand il part.
- **Le dehors** entre avec la porte : les lieux de l'étape 2, ceux du départ du parcours choisi, à moitié de leur niveau. Ils prennent toute leur place quand il sort, et restent jusqu'à ce que la sortie sonne à son tour. Sans la vraie route derrière la porte (décor peint), pas de dehors.
- **Au calme, le silence revient** : 12 s sans mouvement, et le dehors s'efface. L'accueil peut rester ouvert longtemps ; un bruit constant n'y apprend rien.
- Au volume par défaut, depuis le 26 décembre : 6 à 9 dB sous les premiers réglages.
- **Un interrupteur au garage** (le haut-parleur de l'en-tête), le même que celui du menu de la sortie : on coupe un son là où il se fait. L'ancien menu, muet, ne l'a pas.
- Un seul fichier CC0 de 42 Ko, téléchargé au premier bruit. Mouvements réduits ou appareil qui peine : rien ne marche, donc aucun pas ; la porte s'ouvre d'un coup.

## Règles

- **On n'entend que le garage et la sortie**. En sortie : l'écran Sortie ouvert, la page visible, une sortie ou une course en cours. Une pause, un arrêt ou un changement d'écran fond le son en moins d'une seconde.
- **Réglages** dans le menu de la sortie, section « Son » : un interrupteur et un volume (60 % au départ), gardés sur l'appareil.
- **Le son ne casse jamais la sortie** : sans Web Audio, ou s'il échoue, on roule sans son.
- **Le premier geste débloque le son** (règle des navigateurs). Avant lui, silence, sans message.
- **La roue libre du joueur s'entend** (Tom, 26 décembre) : d'abord écartée, son home trainer la faisant en vrai, puis demandée à l'arrêt des jambes.

## Approches

1. **Pneu, air et coureurs calculés en direct ; lieux enregistrés** (retenue au départ). Le calcul suit la vitesse sans boucle audible et ne pèse rien à télécharger ; un oiseau ou une foule calculés sonneraient faux. Depuis le 26 décembre, le son du joueur est enregistré lui aussi : calculé, il sonnait faux.
2. Tout enregistré : plus naturel à vitesse fixe, mais il faut des boucles par vitesse et par sol, plusieurs Mo, et les raccords s'entendent.
3. Tout calculé : rien à télécharger, mais les lieux sonneraient synthétiques.

## Hors du périmètre

Musique dans l'application, intégration d'un service de musique, voix, bips de séance, bruits de pas de la course à pied, moteurs de voitures proches.

## Ce qui se vérifie sur l'appareil

Les tests ne disent ni si c'est beau, ni ce que fait un vrai iPhone : mélange avec Spotify ou Apple Music, bouton silencieux, retour après un appel.
