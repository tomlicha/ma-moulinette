import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Ta progression devient une montée',
  text: 'En touchant ton coureur sur l’accueil, tu le vois grimper vers le niveau suivant, découvres les pièces qui t’attendent et les choisis au bord de la route.',
  icon: 'layers',
  target: { view: 'accueil', label: 'Voir ma montée' },
} satisfies CatalogEntry;
