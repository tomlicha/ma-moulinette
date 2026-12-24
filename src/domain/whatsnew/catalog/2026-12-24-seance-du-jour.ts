import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'Ta séance du jour est prête',
  text: 'Elle t’attend au tableau du garage et part à ton premier coup de pédale ; choisis-en une autre, ou la sortie libre, si tu préfères.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
