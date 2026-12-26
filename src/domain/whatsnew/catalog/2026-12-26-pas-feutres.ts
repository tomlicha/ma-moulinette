import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Des pas feutrés au garage',
  text: 'Dans ton garage, tes pas ne claquent plus : on les entend à peine, comme avec des semelles souples.',
  icon: 'route',
  target: { view: 'accueil', label: 'Aller au garage' },
} satisfies CatalogEntry;
