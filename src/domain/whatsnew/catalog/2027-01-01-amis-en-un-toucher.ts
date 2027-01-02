import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'people',
  title: 'Tes amis en un toucher',
  text: '« Amis » dit si tu es en ligne et combien de coureurs sont connectés ; un toucher ouvre leur liste, tes amis en tête.',
  target: { view: 'accueil', label: 'Voir le garage' },
} satisfies CatalogEntry;
