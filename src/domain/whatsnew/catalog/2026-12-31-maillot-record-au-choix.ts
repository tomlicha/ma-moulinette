import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'layers',
  title: 'Ton maillot de record, si tu veux',
  text: 'Avec un record du jour, ton maillot vert ou à pois, plus éclatant, s’enfile tout seul sur son segment ; ailleurs tu gardes ta tenue, sauf si tu le mets au vestiaire.',
  target: { view: 'accueil', label: 'Voir ma tenue' },
} satisfies CatalogEntry;
