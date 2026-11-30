import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Rouler avec quelqu’un',
  text: 'Dans « En ligne » sur l’accueil, ajoute des amis d’une étoile et rejoins un coureur en sortie : l’écart s’affiche et un coup de pouce t’aide à recoller.',
  icon: 'people',
  target: { view: 'accueil', label: 'Voir qui est en ligne' },
} satisfies CatalogEntry;
