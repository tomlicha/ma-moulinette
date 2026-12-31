import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'layers',
  title: 'Ton maillot de record, si tu veux',
  text: 'Avec un record du jour, tu gardes ta tenue : le maillot vert ou à pois t’attend au vestiaire, à enfiler quand tu veux le montrer.',
  target: { view: 'accueil', label: 'Voir ma tenue' },
} satisfies CatalogEntry;
