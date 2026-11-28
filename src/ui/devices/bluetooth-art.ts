import type { StepArt } from '../../infra/sensors/ble/bluetooth-problem';

/** La rune Bluetooth, centrée sur (x, y). */
const rune = (x: number, y: number, color: string) =>
  `<path d="M${x - 5} ${y - 5}l10 10-5 5v-20l5 5-10 10" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Un interrupteur allumé, coin gauche en (x, y). */
const toggle = (x: number, y: number) => `<rect x="${x}" y="${y}" width="40" height="22" rx="11" fill="#3BB273"/><circle cx="${x + 29}" cy="${y + 11}" r="8.5" fill="#fff"/>`;

/** Une fenêtre à barre de titre, comme celle d'un navigateur ou des réglages. */
const frame = '<rect x="30" y="18" width="140" height="84" rx="10" fill="#fff"/><path d="M30 34V28a10 10 0 0 1 10-10h120a10 10 0 0 1 10 10v6z" fill="#E7DED2"/><g fill="#B7AD9E"><circle cx="40" cy="26" r="2.5"/><circle cx="49" cy="26" r="2.5"/><circle cx="58" cy="26" r="2.5"/></g>';

const line = (x: number, y: number, width: number) => `<rect x="${x}" y="${y}" width="${width}" height="6" rx="3" fill="#D9CFC0"/>`;

const DRAWINGS: Record<StepArt, string> = {
  // Les réglages : la ligne Bluetooth, interrupteur allumé.
  switch: `${frame}<rect x="40" y="46" width="120" height="34" rx="8" fill="#EAF1FB"/>${rune(55, 63, '#1E63D6')}${line(68, 60, 34)}${toggle(112, 52)}${line(46, 88, 70)}`,
  // L'autorisation du navigateur : un bouclier et l'interrupteur du navigateur.
  permission: `${frame}<path d="M66 44l20 7v16c0 13-9 21-20 26-11-5-20-13-20-26V51z" fill="#C2410C"/><path d="M57 67l7 7 12-14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="108" cy="62" r="10" fill="#4F5865"/><circle cx="108" cy="62" r="4" fill="#fff"/>${toggle(124, 51)}${line(98, 82, 62)}`,
  // Quitter puis rouvrir : la flèche qui boucle autour du bouton marche.
  restart: `${frame}<path d="M122 68a22 22 0 1 1-7-16" fill="none" stroke="#C2410C" stroke-width="7" stroke-linecap="round"/><path d="M120 39v17h-17z" fill="#C2410C"/><path d="M100 57v14" stroke="#14171A" stroke-width="6" stroke-linecap="round"/>`,
  // L'adresse à coller dans la barre du navigateur.
  address: `${frame}<rect x="38" y="42" width="124" height="22" rx="11" fill="#fff" stroke="#C2410C" stroke-width="2.5"/><text x="48" y="57" font-family="monospace" font-size="11" fill="#14171A">chrome://…</text><path d="M138 62l18 19-9 1 5 11-6 3-5-11-6 6z" fill="#14171A"/>${line(46, 78, 60)}${line(46, 90, 44)}`,
  // Un ordinateur géré : un cadenas.
  managed: `<rect x="52" y="24" width="96" height="62" rx="8" fill="#fff"/><path d="M36 92h128l-6 10H42z" fill="#4F5865"/><path d="M88 54v-8a12 12 0 0 1 24 0v8" fill="none" stroke="#14171A" stroke-width="6"/><rect x="82" y="52" width="36" height="28" rx="5" fill="#C2410C"/><circle cx="100" cy="64" r="4" fill="#fff"/><path d="M100 66v7" stroke="#fff" stroke-width="3"/>`,
  // Une clé Bluetooth à brancher.
  adapter: `<rect x="34" y="34" width="46" height="56" rx="6" fill="#4F5865"/><rect x="66" y="52" width="14" height="20" fill="#14171A"/><rect x="92" y="53" width="18" height="18" fill="#B7AD9E"/><rect x="108" y="46" width="56" height="32" rx="8" fill="#fff"/>${rune(136, 62, '#1E63D6')}<path d="M90 90H64m8-7-9 7 9 7" fill="none" stroke="#C2410C" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  // Retour sur la page : l'écran Appareils, la coche.
  back: `${frame}<rect x="42" y="44" width="52" height="48" rx="8" fill="#E4BE76"/><rect x="106" y="44" width="52" height="48" rx="8" fill="#9CC27F"/><circle cx="100" cy="68" r="19" fill="#3BB273"/><path d="M91 68l7 7 12-14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
};

/** Le dessin d'une étape : décoratif, la phrase sous lui dit tout. */
export const stepArt = (art: StepArt): string =>
  `<svg viewBox="0 0 200 120" aria-hidden="true" focusable="false"><rect width="200" height="120" fill="#F4EDE3"/>${DRAWINGS[art]}</svg>`;
