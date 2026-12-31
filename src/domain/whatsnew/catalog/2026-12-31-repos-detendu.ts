import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  icon: 'home',
  title: 'Un repos plus détendu',
  text: 'Au garage, ton cycliste attend une main sur la hanche, sans bras ni pieds qui s’emmêlent.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
