# L'environnement sonore

Demande de Tom, 24 décembre 2026 : « travailler sur l'environnement sonore de l'application au complet, exemple bruit du pneu contre la route, personne nous dépassant, ville, etc. » L'application est muette jusqu'ici.

## But

Se sentir dehors : la route sous le pneu, l'air, ceux qui doublent, l'endroit où l'on est.

**Hypothèse de tout le mixage (Tom) : la plupart des cyclistes écoutent déjà quelque chose** (musique, podcast, vidéo). Il n'y a donc **qu'un seul mixage**, fait pour vivre sous une musique, et **aucun réglage « avec ma musique »**.

## Ce que cette hypothèse impose

- **Ce qui apporte une information passe devant** : un coureur qui arrive, le sol qui change. Un bruit constant s'efface.
- **Rien ne coupe ni ne baisse la musique** d'une autre application. Sur iPhone et iPad, la session audio est demandée en `ambient` quand le navigateur le permet.
- **Rien de musical** chez nous : pas de note tenue, pas de rythme, pas de mélodie qui jurerait avec un morceau.
- **Discret** : au volume par défaut, environ −28 LUFS à 30 km/h et −19 au passage d'un coureur, pour une musique autour de −14. Tom a comparé avec une version 10 dB plus forte et l'a trouvée trop forte (24 décembre). Qui veut plus monte le volume ; un limiteur empêche alors toute saturation.

## Les sons

| Étape | Son | Règle |
|---|---|---|
| **1** | Le pneu | Monte et s'éclaircit avec la vitesse. Change selon le sol : asphalte, route de campagne plus granuleuse, béton de la piste, pavés, route déneigée (plus mate), Route arc-en-ciel (lisse). Muet à l'arrêt, en cabine et à pied |
| **1** | L'air | Croît avec le carré de la vitesse, s'adoucit dans une roue (aspiration), respire en rafales lentes |
| **1** | Les autres coureurs | Trois au plus. Entendus à moins de 25 m, du côté où la vue 3D les montre, plus sourds derrière. Celui dont l'écart change s'entend bien plus que celui qui reste à côté |
| 2 | Les lieux | Ville, forêt, sommet, eau, neige, vélodrome, Route arc-en-ciel et cabines. Enregistrements libres de droits, chargés à la demande, en fondu. En ville, une rumeur lointaine : aucune voiture proche, puisqu'on n'en voit aucune |
| 3 | Le garage | Porte, pas, vélo décroché, le dehors qui entre |

Chaque étape est une livraison. Ce document fixe l'ensemble ; le plan du même jour couvre l'étape 1.

## Règles

- **On n'entend que la sortie** : l'écran Sortie ouvert, la page visible, une sortie ou une course en cours. Une pause, un arrêt ou un changement d'écran fond le son en moins d'une seconde.
- **Réglages** dans le menu de la sortie, section « Son » : un interrupteur et un volume (60 % au départ), gardés sur l'appareil.
- **Le son ne casse jamais la sortie** : sans Web Audio, ou s'il échoue, on roule sans son.
- **Le premier geste débloque le son** (règle des navigateurs). Avant lui, silence, sans message.
- **Pas de chaîne ni de roue libre du joueur** : son home trainer les fait déjà en vrai.

## Approches

1. **Pneu, air et coureurs calculés en direct ; lieux enregistrés** (retenue). Le calcul suit la vitesse sans boucle audible et ne pèse rien à télécharger ; un oiseau ou une foule calculés sonneraient faux.
2. Tout enregistré : plus naturel à vitesse fixe, mais il faut des boucles par vitesse et par sol, plusieurs Mo, et les raccords s'entendent.
3. Tout calculé : rien à télécharger, mais les lieux sonneraient synthétiques.

## Hors du périmètre

Musique dans l'application, intégration d'un service de musique, voix, bips de séance, bruits de pas de la course à pied, moteurs de voitures proches.

## Ce qui se vérifie sur l'appareil

Les tests ne disent ni si c'est beau, ni ce que fait un vrai iPhone : mélange avec Spotify ou Apple Music, bouton silencieux, retour après un appel.
