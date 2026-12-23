import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ta dernière sortie est sauvegardée',
  text: 'Un envoi a raté ? Sur l’accueil, « Dernière sortie » te redonne ton fichier, à télécharger ou à synchroniser d’un seul bouton.',
  icon: 'sync',
  target: { view: 'accueil', label: 'Voir l’accueil' },
} satisfies CatalogEntry;
