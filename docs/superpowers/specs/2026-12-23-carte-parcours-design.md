# Carte des parcours : un seul monde illustré

23 décembre 2026. Demande : rendre la carte du monde plus attractive et interactive, et qu'un toucher sur le poster des parcours ouvre directement un écran qui ne fait qu'un avec le choix du parcours, sans liste à part.

**Référence visuelle :** la [maquette cliquable](https://claude.ai/artifact/T7zuPQXwWmqJ9B9gEKB79L) (privée). Elle fixe le style, la composition et les gestes. Son code est jetable : on le réécrit dans l'application.

## But

Aujourd'hui, choisir un parcours ouvre un panneau de vignettes, et la carte est une seconde fenêtre (« Voir la carte du monde »), cadrée sur les Érables. On veut un seul écran, qu'on a envie de regarder et de toucher, où l'on choisit son parcours dans le monde.

## Ce qui est construit

- **Ouverture.** Dans le garage, toucher l'affiche ouvre l'écran plein cadre. Le panneau de vignettes n'y sert plus.
- **Le monde.** Une carte illustrée d'un seul écran, sans échelle : Oisans à l'ouest, Laurentides à l'est, Montréal au sud-est, lac au sud, col au centre, nuit arc-en-ciel en haut sur ses nuages. Montagnes, forêts, érables, eau, villages, moulin, ascenseur céleste.
- **Les parcours.** Les vrais tracés, tirés des données du jeu, chacun avec sa pastille illustrée (nom, distance, dénivelé) reliée par un trait. Le parcours mis en avant est illuminé, avec son départ et un coureur qui le parcourt.
- **La fiche**, toujours en bas à droite : illustration (absente sur téléphone), nom, distance, montée, pente maximale, profil, crédits des vraies routes, bouton « Choisir ce parcours ».
- **Gestes.** Toucher une pastille ou un tracé met le parcours en avant sans le choisir. « Choisir ce parcours » le retient et ferme. La croix et Échap ferment sans rien changer. Au clavier, les pastilles sont des boutons et le focus revient à l'affiche.
- **Vie.** Le coureur avance, le moulin tourne, la montgolfière et le voilier flottent. Tout s'arrête si le système demande moins d'animations, et rien ne tourne quand l'écran est fermé.
- **Tailles.** La composition s'adapte à la fenêtre sans défiler, avec une disposition resserrée sur téléphone couché. En portrait, l'invitation à tourner l'appareil existante suffit.

## Décisions

- **Un seul écran** (choix de Tom). Il tient environ 10 parcours ; au-delà il faudra revoir la composition.
- **La place de chaque parcours est une donnée**, une entrée par parcours (zone, position de la pastille). Un test échoue si un parcours de `WORLDS` n'en a pas, ou si deux pastilles se chevauchent aux tailles de référence (1280 × 800 et 844 × 390). Le décor, lui, est composé à la main.

### Proposées par Claude, à confirmer

- **Rien ne se perd du plan actuel** : un lien « Plan détaillé » dans la fiche ouvre la carte d’aujourd’hui sur le parcours mis en avant (carrefours, altitudes, kilomètres). Le zoom animé depuis la carte illustrée viendra plus tard.
- **Hiver** (1er décembre à fin février) : Montréal et Mont-Tremblant sont enneigés sur la carte, comme dans le jeu.
- **Course à pied** : le personnage qui avance sur le tracé est un coureur à pied.
- **Inchangés** : les flèches ‹ › de l'affiche, et l'ancien menu avec ses vignettes et son lien vers la carte actuelle.

## Contraintes

- Couches du projet : la géométrie et les places dans `src/domain/` (sans DOM), la vue dans `src/ui/home/`, le branchement dans `src/composition/`. Rien dans `main.ts`.
- Dessin en SVG, sans nouvelle image à télécharger ; `npm run budget` doit passer.
- La scène 3D du garage n'est pas redessinée tant que la carte la recouvre.
- Fluide sur iPhone : à mesurer (skill `scenes-animees`).
- Une entrée de nouveauté.
- Tests unitaires à côté de chaque classe ; scénarios sur les cinq appareils, joués par la CI. Les scénarios qui choisissent un parcours par le panneau (`garage`, `app`, `cabines`, `hiver`) ou ouvrent la carte (`alpe`, `montreal`, `tremblant`) sont repris.

## Hors champ

Zoom animé vers le détail ; glisser ou zoomer la carte ; nouveaux parcours ; carte pendant la sortie.

## Pistes étudiées

| Piste | Gain | Coût | Verdict |
|---|---|---|---|
| A : liste à gauche, carte à droite | les 7 parcours d'un coup, simple | la liste se sent séparée de la carte | écartée par Tom |
| B : vignettes en bas | grandes images | carte écrasée, illisible sur iPhone | écartée |
| **C : un monde illustré, parcours posés dessus** | un tout, attirant | places et décor composés à la main | **retenue** |
| C étendue : carte plus grande en zones, qu'on fait glisser | pas de limite de parcours | gestes tactiles, vue d'ensemble perdue | écartée par Tom pour l'instant |

## Laissé à la réalisation

Détail du décor et des couleurs (à partir de la maquette, selon le skill `design-iteratif`), découpage des classes, mise en œuvre des animations.
