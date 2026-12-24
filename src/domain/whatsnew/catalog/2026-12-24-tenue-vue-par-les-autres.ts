import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'people',
  title: 'Ta tenue se voit',
  text: 'Les autres voient ton vélo et ta tenue, et toi les leurs : un ami qui court paraît en course à pied, chacun dit ce qu’il fait, et tu restes visible même à l’arrêt.',
  featured: true,
  target: { view: 'accueil', label: 'Voir mes amis' },
} satisfies CatalogEntry;
