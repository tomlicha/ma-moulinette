---
name: design-iteratif
description: À utiliser pour tout travail d'apparence dans Ma moulinette (modèles 3D, avatar, visage, chaussures, vélo, décor, garage, écrans, icônes, illustrations), surtout quand l'utilisateur donne une référence, demande plus beau, dit « itère » ou signale que c'est brouillon, pas naturel, ou qu'on voit des défauts.
---

# Design : itérer jusqu'au résultat, puis seulement montrer

**Principe : un design se juge sur l'image, vue de près, pas sur le code ni sur des tests verts.** On ne montre à l'utilisateur qu'un résultat qu'on jugerait satisfaisant à côté de sa référence.

**Standards : lire [standards.md](standards.md) avant de commencer.** Tout retour de Tom sur l'apparence s'y ajoute dans le même changement.

## Marche à suivre

1. **Capturer l'état de départ** (ce sera le « avant »).
2. **Lire la référence** : noter les trois à cinq traits qui la font reconnaître. Pour un objet du réel (chaussure, casque, vélo), regarder d’abord des photos de vrais produits (navigateur intégré, sous plusieurs angles), même si l’utilisateur a donné une image. Sans marque ni logo imité.
3. **Boucler** : changer une chose, capturer de près sous au moins trois angles et à la distance du jeu, regarder chaque image, lister les défauts, corriger. On s'arrête quand la liste est vide, pas quand le code est écrit.
4. **Vérifier** (voir plus bas), puis **envoyer l'avant et l'après** avec `SendUserFile` : l'utilisateur ne voit pas les images des outils.

Pendant la boucle, un nouveau reproche de l'utilisateur s'ajoute à la liste des défauts.

**Pendant qu'on itère après un refus, la CI ne tourne pas** (consigne de Tom) : annuler les runs en cours de la PR et finir chaque message de commit intermédiaire par `[skip ci]`. Le commit de la version retenue se pousse sans, pour que la CI rejoue.

## Chasse aux défauts : à regarder sur chaque image

| Défaut | Exemple déjà rencontré ici |
|---|---|
| Pièces qui se traversent ou se frôlent | Tube de selle « qui frotte » alors qu'il restait 8 mm : ses flancs cachaient le jeu de profil. Juger la silhouette, puis l'écrire en test |
| Lame, pointe, queue qui dépasse | Potence rabotée en lame par un plan de coupe incliné |
| Bosses, paliers, cassures dans une courbe | `keys()` marque un palier à chaque clé : une courbe d'un seul jet pour un profil |
| Bouts en biseau, jour entre deux pièces | Bout de selle sans tranches serrées (`sCuts`) |
| Surface « trop plate » | Des bourrelets de la même couleur ne se lisent pas : le relief vient des contrastes (gorge sombre, col, coque de talon, molettes en saillie) |
| Jour à travers une pièce creuse | Faces à une seule peau : regarder aussi de dos et par les ouvertures |
| Détails noirs sur noir | Une zone très métallique paraît noire (pas de carte d'environnement) |
| Proportions trop épaisses ou trop fines | Tube diagonal : montrer avant d'affiner deux fois |
| Ce qui ne se voit plus à la distance du jeu | Traits plus fins qu'un pixel |
| Ailleurs que la vue travaillée | Photo de la pièce au vestiaire (`piece-framing.ts`), les deux personnages, les autres couleurs |

## Capturer

`npx vite --port 5391`, puis `PORT=5391 node tools/preview/shoot.mjs <image.png> "<requête>" <l> <h>` :

- `shot=close&yaw=90&zoom=1.35` : le cycliste sur son vélo ;
- `shot=head&head=<nom>&yaw=40&dist=0.6` : un gros plan, à partir d'un `tools/preview/essais/<nom>.glb` provisoire qui porte les nœuds `focus`, `face`, `up` ;
- le vestiaire et le garage se capturent avec Playwright (`tools/e2e/lib.cjs`, `openPage`), Chrome avec la carte graphique.

Supprimer les scripts d'essai et `tools/preview/essais/` avant de commiter. Ne pas reconstruire les modèles pendant qu'un banc ou un scénario les lit.

## Avant de montrer

- [ ] Chaque règle de [standards.md](standards.md) vérifiée sur les captures ; les retours reçus y sont notés.
- [ ] Modèles reconstruits (`npm run assets -- …`), tests des modèles, `tsc`, lint, `npm run budget`.
- [ ] Triangles ajoutés : mesurer avant et après (skill `scenes-animees`).
- [ ] Scénarios sur les cinq appareils, ou l'écart dit.
- [ ] Entrée de nouveauté (CLAUDE.md).

## Excuses qui ne valent pas

| On se dit | En réalité |
|---|---|
| « Les tests passent, je montre » | Aucun test ne voit qu'une forme est laide |
| « De loin ça va » | L'utilisateur regarde de près |
| « C'est un détail » | C'est ce qu'il signalera au message suivant |
| « Un angle suffit » | La lame de la potence ne se voyait que de profil |
