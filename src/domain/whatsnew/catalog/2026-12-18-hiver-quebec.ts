import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'L’hiver au Québec',
  text: 'Jusqu’au 1er mars, Montréal et Mont-Tremblant sont sous la neige : il neige pendant que tu roules, les lacs sont gelés et les pistes de ski damées.',
  icon: 'sun',
  featured: true,
  target: { view: 'accueil', label: 'Choisir Montréal ou Tremblant' },
} satisfies CatalogEntry;
