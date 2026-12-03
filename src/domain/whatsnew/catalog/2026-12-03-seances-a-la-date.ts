import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Tes séances prévues, à leur date',
  text: 'Les séances de ton calendrier affichent leur date, celles des 7 prochains jours en tête ; une fois faites (ou manquées depuis une semaine), tu les retrouves dans l’Archive.',
  icon: 'sync',
  target: { view: 'seances', label: 'Voir les séances' },
} satisfies CatalogEntry;
