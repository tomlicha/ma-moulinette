import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Mont-Tremblant prend vie',
  text: 'À Mont-Tremblant, tu roules maintenant entre des terrasses au village, des boîtes aux lettres, des cordes de bois et des canots près des lacs ; l’hiver, les skis sortent.',
  icon: 'route',
  target: { view: 'accueil', label: 'Choisir Mont-Tremblant' },
} satisfies CatalogEntry;
