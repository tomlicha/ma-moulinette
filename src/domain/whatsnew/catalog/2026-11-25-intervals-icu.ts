import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'intervals.icu : séances et sorties dans les deux sens',
  text: 'Connecte intervals.icu depuis le menu du compte : tes séances vélo des 14 prochains jours arrivent toutes seules, « Envoyer à intervals.icu » place une séance de l’éditeur dans ton calendrier, et ta sortie terminée s’y dépose d’un bouton.',
  icon: 'sync',
  target: { view: 'seances', label: 'Ouvrir l’éditeur' },
} satisfies CatalogEntry;
