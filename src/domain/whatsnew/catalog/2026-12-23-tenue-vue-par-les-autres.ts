import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ta tenue se voit',
  text: 'Les autres te voient avec les pièces que tu as choisies, et un ami qui court apparaît en train de courir, sur la route comme derrière la porte du garage.',
  icon: 'people',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
