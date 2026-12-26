import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Un menu au garage',
  text: 'Amis, défis, tenue, ta fiche et réglages ont chacun leur bouton en haut du garage : tu les trouves du premier coup, et toucher les objets marche toujours.',
  icon: 'home',
  target: { view: 'accueil', label: 'Voir le garage' },
} satisfies CatalogEntry;
