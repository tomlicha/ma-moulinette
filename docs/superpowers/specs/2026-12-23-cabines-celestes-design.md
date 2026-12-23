# Cabines célestes : l'ascenseur et le téléphérique à travers les étoiles

23 décembre 2026. Demande : refaire l'ascenseur de la Route arc-en-ciel et le téléphérique qui redescend, « beaucoup plus jolis, avec des animations à l'intérieur », dans un univers féerique et galactique (étoiles, étoiles filantes, fond étoilé). Itérations jusqu'à un résultat correct, sans validation intermédiaire.

## But

Le trajet en cabine, où l'on ne pédale pas pour avancer (40 s et 90 s), devient un moment qu'on attend : on traverse les étoiles.

## Ce qui est construit

- **Voile cosmique.** La nuit tombe au départ de la cabine et le jour (ou le ciel du parcours) revient avant l'arrivée : ciel profond, Voie lactée, nébuleuses très douces, étoiles fines, étoiles filantes rares. La lumière et la brume du monde suivent, les nuages disparaissent. La force du voile ne dépend que de l'avancée du trajet (aucun état : une reprise en route donne la même image).
- **Cabine céleste, commune aux deux.** Plancher-galaxie qui tourne, anneau qui se remplit avec le trajet, balustrade à étoiles, arceaux dorés en dôme, étoile au sommet, lanternes, poussière d'étoiles qui monte.
- **Ascenseur.** Colonne en double hélice d'étoiles qui s'allument au passage, flux de poussière, gares à rose des étoiles.
- **Téléphérique.** La cabine, plus petite, traîne une queue de comète ; câble perlé de lumières ; pylônes et gares coiffés d'étoiles.
- **Caméra.** Au milieu du trajet elle prend du recul et tourne un peu autour de la cabine, en restant basse (le cycliste au-dessus du bandeau du HUD, les étoiles en haut) ; aux deux bouts elle est la caméra de poursuite ordinaire.

## Décisions

- **Ciel épuré** (retour de Tom sur la première version) : plus de planète à anneaux, de lune ni de petites planètes dans la cabine ; la qualité vient des étoiles et de la Voie lactée.
- **Le voile est propre au trajet**, pas au parcours : le téléphérique de l'Alpe traverse la nuit en plein jour. L'autre choix (ne décorer que la cabine, ciel inchangé) ne donnait pas le « fond d'étoiles » demandé.
- **Tout ce qui bouge se calcule dans la carte graphique** (sommets et pixels) : aucun tampon renvoyé par image.
- **Rien ne coûte hors trajet** : le ciel cosmique et les particules sont masqués (et préparés d'avance par `compileRest`).
- **Le fond du ciel est calculé aux sommets, les étoiles sont des points** : calculé à chaque pixel, le ciel était la pièce la plus chère du trajet.
- **Rien ne change** à la physique, au dénivelé, au HUD, au trajet ni aux durées.

## Hors champ

Sons ; cabine pour les autres coureurs.
