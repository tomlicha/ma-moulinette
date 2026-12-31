import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Proposer et inviter au mur',
  text: 'Propose une sortie et invite tes amis sans quitter le mur du garage : l’affiche se dessine à mesure que tu choisis.',
  icon: 'people',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
