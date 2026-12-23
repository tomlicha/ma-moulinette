import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ta dernière sortie est sauvegardée',
  text: 'Un envoi a raté ? Dans l’ordinateur du garage, « Dernière sortie » te redonne ton fichier, à télécharger ou à synchroniser d’un seul bouton.',
  icon: 'sync',
  target: { view: 'accueil', label: 'Voir l’accueil' },
} satisfies CatalogEntry;
