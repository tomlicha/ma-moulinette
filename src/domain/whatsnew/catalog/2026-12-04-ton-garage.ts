import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'Ton garage',
  text: 'L’accueil devient ton garage en 3D : touche le placard pour sortir ton matériel, le tableau pour y écrire ta séance, l’affiche pour choisir ton parcours et l’ordinateur pour relier Strava ; ton cycliste t’y attend, adossé au mur, et marche jusqu’à ce que tu touches ; la porte du garage se lève sur tes amis en train de rouler. Tu préfères l’ancien menu ? Un bouton en haut de l’accueil y revient, et le garage ne pèse alors plus rien.',
  icon: 'home',
  art: 'home',
  target: { view: 'accueil', label: 'Entrer dans le garage' },
} satisfies CatalogEntry;
