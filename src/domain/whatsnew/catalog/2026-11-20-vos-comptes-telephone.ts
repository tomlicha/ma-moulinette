import type { CatalogEntry } from '../entries';

export default {
  kind: 'improved',
  title: 'Strava et Final Surge, bien visibles',
  text: 'Sur téléphone, le bouton Strava et le menu de ton compte sont de nouveau en haut à droite. Strava et Final Surge y montrent leur logo quand ils sont connectés : un toucher ouvre leurs infos et leur déconnexion.',
  icon: 'sync',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
