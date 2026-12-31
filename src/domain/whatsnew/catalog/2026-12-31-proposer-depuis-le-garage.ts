import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Proposer depuis le garage',
  text: 'Quand aucune sortie n’est prévue, une affiche « + » t’attend au mur du garage : touche-la pour en proposer une.',
  icon: 'people',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
