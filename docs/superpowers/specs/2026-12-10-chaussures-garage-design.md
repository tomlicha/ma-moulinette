# Chaussures de course réalistes

Fiche de conception, 10 décembre 2026. À relire avant tout code.

## Pourquoi

Les chaussures posées sur le paillasson du garage sont « trop peu réalistes » : quatre boîtes chacune. Elles doivent se lire tout de suite comme une paire de chaussures de running.

## Approches envisagées

1. **Un modèle dessiné pour le garage seul** : forme libre et très légère, mais deux chaussures différentes entre le paillasson et le coureur.
2. **La chaussure du coureur 3D, retravaillée et partagée** (retenue par Tom) : la même au paillasson et aux pieds du coureur. Elle est aujourd'hui assez simple et doit être refaite avant d'être reprise.

## Ce qui est construit

**Modèle de référence** (choix de Tom) : la Nike Pegasus, chaussure d'entraînement. On en reprend les proportions et les lignes, **sans logo ni nom de marque**.

**La forme**, écrite une seule fois dans le générateur (`tools/assets/`, dans son propre fichier plutôt que dans `avatar.ts`) :

- semelle intermédiaire haute au talon, nettement plus fine à l'avant (environ 37 mm contre 27), le talon un peu évasé vers l'arrière, la pointe relevée ;
- semelle d'usure sombre à crampons en gaufre, visibles sur la tranche ;
- tige enveloppante d'un seul tenant : bout arrondi et large, cou-de-pied qui monte, contrefort de talon ;
- ouverture creuse, col de talon bien rembourré, languette ;
- lacets en travers, une bande à nous sur le flanc ;
- facettes visibles, comme le reste du garage.

**Les couleurs** (maquette validée par Tom) : tige aux chaussures choisies au vestiaire, sinon à la couleur du maillot ; mousse et lacets blancs ; semelle d'usure, bande, contrefort et col sombres.

**Le vestiaire** (demandé avec la maquette) : le dessin d'une paire de chaussures est le profil de ce modèle, tiré des mêmes cotes (`src/shared/running-shoe.ts`).

**Deux usages :**

- le coureur à pied (`runner.glb`), articulé sur l'os du pied comme aujourd'hui ;
- la paire du paillasson, dans un petit fichier immobile `shoes.glb`, chargé avec le vélo et le personnage pour être là dès la première image. Les deux sont posées un peu de travers.

## Ce qui ne change pas

Les chaussures de vélo, la place et la taille du paillasson, la zone qu'on touche, la pastille verte « tapis connecté ».

## Contraintes

- `shoes.glb` reste petit : moins de 40 Ko et 3 000 triangles pour la paire.
- La paire immobile ne coûte qu'un dessin de plus au garage (voir `.claude/skills/scenes-animees`). La pastille passe au bout du paillasson : au milieu, elle cachait une chaussure.
- Le capteur de foulée reste posé sur le flanc de la chaussure droite du personnage, sans s'y enfoncer.
- Une entrée de nouveauté (`improved`).

## Vérification

- Tests unitaires de la forme (dimensions, semelle au sol, régions de couleur) et du décor (paire présente, pastille).
- Captures du garage (ordinateur et téléphone en paysage) et du coureur de près, **montrées à Tom avant la PR**.
- Les scénarios de bout en bout du garage sur les cinq profils, joués par la CI.

## Laissé à la réalisation

Les cotes exactes, le nombre de facettes et l'angle des deux chaussures, réglés sur les captures.
