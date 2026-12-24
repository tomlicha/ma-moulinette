import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Les carrefours de Montréal',
  text: 'À Montréal, tu franchis de vrais carrefours, avec feux, panneaux « ARRÊT » et barrières de course, et tu aperçois les ruelles entre les plex.',
  icon: 'sun',
  target: { view: 'accueil', label: 'Choisir Montréal' },
} satisfies CatalogEntry;
