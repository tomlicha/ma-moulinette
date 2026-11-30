import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'La route arc-en-ciel',
  text: "Une route de lumière dans le ciel de nuit. Un ascenseur céleste t'y emmène en 40 secondes, sans compter la montée.",
  icon: 'route',
  featured: true,
  art: 'rainbow',
  target: { view: 'accueil', label: 'Essayer cette route' },
} satisfies CatalogEntry;
