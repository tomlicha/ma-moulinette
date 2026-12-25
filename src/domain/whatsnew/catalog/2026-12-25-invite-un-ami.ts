import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  icon: 'home',
  title: 'Invite un ami',
  text: 'Invite un ami en ligne à ton rendez-vous : ton nom et l’heure s’affichent à la porte de son garage, avec « J’y serai » ou « Non merci » pour répondre.',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
