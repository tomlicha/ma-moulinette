import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Tes séances partent sur ta montre Garmin',
  text: 'Connecte Garmin Connect depuis le menu du compte : « Envoyer à Garmin », dans l’éditeur, place ta séance dans ton calendrier, et elle arrive sur ta montre ou ton compteur.',
  icon: 'sync',
  target: { view: 'seances', label: 'Ouvrir l’éditeur' },
} satisfies CatalogEntry;
