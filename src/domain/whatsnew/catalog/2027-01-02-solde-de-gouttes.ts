import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Tes gouttes se voient enfin',
  text: 'Au vestiaire, le nombre de gouttes à dépenser s’affiche en grand : tu vois d’un coup d’œil ce que tu peux t’offrir.',
  icon: 'layers',
  target: { view: 'accueil', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
