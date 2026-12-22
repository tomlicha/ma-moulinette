# Têtes des avatars

`head-m.glb` et `head-f.glb` sont les têtes de l'homme et de la femme : peau peinte, cheveux et cils, déjà réduits.
La fabrication des avatars (`npm run assets`) les lit telles quelles. **Blender n'est nécessaire que pour les retoucher.**

## Source et licence

Maillages de départ : « Human Base Meshes » de Blender Studio, version 1.4.1, auteur Dan Ulrich, licence **CC0**
(domaine public, inscrite dans les métadonnées des objets `GEO-head_animation_realistic` et
`GEO-body_female_realistic`). Téléchargement :
<https://download.blender.org/demo/asset-bundles/human-base-meshes/>.

Le reste (proportions, sourire, peinture, yeux, cils, coiffure) est fait par [`blender/head.py`](blender/head.py).

## Retoucher une tête

Avec Blender 4.5 (la version portable suffit). D'abord juger sur les rendus :

```powershell
blender -b --factory-startup --python-exit-code 1 --python tools/assets/heads/blender/head.py -- human_base_meshes_bundle.blend m rendus essai
```

Puis exporter et réduire (ici l'homme, `f` pour la femme) :

```powershell
blender -b --factory-startup --python-exit-code 1 --python tools/assets/heads/blender/head.py -- human_base_meshes_bundle.blend m rendus essai export
```

```powershell
node --import ./tools/ts-resolve.mjs tools/assets/heads/import.ts export m
```

Enfin `npm run assets` et `npx vitest run tools/assets`. Les réglages par personnage sont dans le dictionnaire `CFG`
en tête du script (sourire `smile`, yeux `eye_scale`, menton `chin`, couleurs…). Si les yeux changent de taille ou de
place, reporter les valeurs dans `FIGURE` ([`../figure.ts`](../figure.ts)).
