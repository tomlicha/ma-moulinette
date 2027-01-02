import type { CatalogEntry } from '../entries';

export default {
  kind: 'new',
  title: 'En anglais, allemand et espagnol',
  text: 'Ma Moulinette parle maintenant quatre langues : choisis la tienne dans Réglages, ou partage-la avec un ami qui ne lit pas le français.',
  icon: 'people',
  i18n: {
    en: { title: 'In English, German and Spanish', text: 'Ma Moulinette now speaks four languages: pick yours in Settings, or share it with a friend who doesn’t read French.' },
    de: { title: 'Auf Englisch, Deutsch und Spanisch', text: 'Ma Moulinette spricht jetzt vier Sprachen: Wähl deine in den Einstellungen, oder teile sie mit Freunden, die kein Französisch lesen.' },
    es: { title: 'En inglés, alemán y español', text: 'Ma Moulinette ya habla cuatro idiomas: elige el tuyo en Ajustes o compártela con un amigo que no lea francés.' },
  },
} satisfies CatalogEntry;
