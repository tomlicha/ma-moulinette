import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Les sorties au mur',
  text: 'Les prochaines sorties de groupe sont affichées au mur de ton garage : touche une affiche pour t’inscrire ou entrer dans la salle.',
  icon: 'people',
  art: 'home',
  target: { view: 'accueil', label: 'Ouvrir l’accueil' },
} satisfies CatalogEntry;
