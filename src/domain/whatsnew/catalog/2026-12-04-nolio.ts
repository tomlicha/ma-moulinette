import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Nolio : séances et sorties dans les deux sens',
  text: 'Connecte Nolio depuis le menu du compte : tes séances vélo des 14 prochains jours arrivent toutes seules, « Envoyer à Nolio » place une séance de l’éditeur dans ton calendrier, et ta sortie terminée part dans ton carnet.',
  icon: 'sync',
  target: { view: 'seances', label: 'Ouvrir l’éditeur' },
} satisfies CatalogEntry;
