import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Montréal se reconnaît',
  text: 'Sur ton tour de Montréal, tu croises des dépanneurs, de grandes murales, les panneaux de stationnement empilés et, hors de l’hiver, des terrasses.',
  icon: 'sun',
  target: { view: 'accueil', label: 'Choisir Montréal' },
} satisfies CatalogEntry;
