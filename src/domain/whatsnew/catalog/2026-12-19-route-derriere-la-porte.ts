import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'La porte ne s’ouvre plus sur du vide',
  text: 'Sur certains téléphones, la porte du garage s’ouvrait sur un fond bleu uni : tu y vois de nouveau ton parcours avant de partir.',
  icon: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
