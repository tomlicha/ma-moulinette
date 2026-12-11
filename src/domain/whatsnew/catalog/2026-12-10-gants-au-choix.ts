import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Les gants, si tu veux',
  text: 'Tu roules mains nues au départ ; une paire grise t’attend au vestiaire, et « Mains nues » te les fait retirer.',
  icon: 'people',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
