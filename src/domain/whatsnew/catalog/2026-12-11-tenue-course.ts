import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Une tenue pour la course à pied',
  text: 'Quand tu passes en course à pied, ton coureur enfile sa propre tenue : casquette, short et chaussures de course, choisis parmi tes pièces.',
  icon: 'run',
  target: { view: 'accueil', label: 'Voir ma tenue' },
} satisfies CatalogEntry;
