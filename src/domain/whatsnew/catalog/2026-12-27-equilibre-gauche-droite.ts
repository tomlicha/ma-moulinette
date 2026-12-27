import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ton équilibre gauche / droite',
  text: 'Ajoute un capteur de puissance depuis ton garage, même d’un seul côté : la part de chaque jambe s’affiche pendant que tu roules.',
  icon: 'route',
  target: { view: 'appareils', label: 'Ouvrir le garage' },
} satisfies CatalogEntry;
