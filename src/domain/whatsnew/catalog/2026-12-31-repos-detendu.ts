import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'home',
  title: 'Un repos plus détendu',
  text: 'Au garage, ton cycliste change d’attitude en t’attendant, une main sur la hanche puis les bras croisés, sans rien qui s’emmêle.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
