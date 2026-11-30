import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Tes séances TrainingPeaks arrivent toutes seules',
  text: 'Connecte ton compte TrainingPeaks depuis le menu du compte : tes séances vélo des 14 prochains jours apparaissent dans tes séances, prêtes à rouler, et se mettent à jour à chaque ouverture.',
  icon: 'sync',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
