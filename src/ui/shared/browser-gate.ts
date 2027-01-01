import { tr } from '../../shared/i18n/tr';
import './browser-gate.css';

/**
 * L'écran qui remplace l'application quand ce navigateur ne peut pas piloter de trainer : il envoie vers celui qui le
 * peut. Safari sur Mac → Chrome ou Edge, sur le même Mac. iPad et iPhone → Bluefy, gratuit sur l'App Store, ouvert d'un
 * toucher, ou l'extension beacio pour rester dans Safari. Il n'a pas d'issue : ni croix, ni Échap. Il affiche et copie
 * l'adresse, ouvre Bluefy et mène aux téléchargements, rien d'autre.
 */

export type GateTarget = 'chrome' | 'bluefy';

export interface GateLinks {
  /** Bluefy sur l'App Store. */
  bluefy: string;
  /** Ouvre cette page dans Bluefy. */
  bluefyOpen: string;
  /** L'extension Safari beacio sur l'App Store. */
  beacio: string;
}

const CHROME_URL = 'https://www.google.com/chrome/';
const EDGE_URL = 'https://www.microsoft.com/edge/download';

// Gabarits statiques : l'adresse de la page passe par `value`, les liens par `href`.
const LINK = `
  <div class="bg-link">
    <input class="bg-url" data-g="url" type="text" readonly aria-label="${tr('Adresse de Ma Moulinette')}" />
    <button class="bg-copy" type="button" data-g="copy">${tr('Copier l’adresse')}</button>
  </div>
  <p class="bg-done" data-g="done" role="status"></p>`;

// Deux blocs : le pourquoi, puis les gestes ; côte à côte sur iPhone en paysage, l'un sous l'autre ailleurs.
const CHROME = `
<div class="bg-card">
  <div class="bg-intro">
    <p class="bg-eyebrow">${tr('Ma Moulinette')}</p>
    <h1 id="bg-title" class="bg-title">${tr('Ouvre Ma Moulinette dans Chrome ou Edge')}</h1>
    <p class="bg-text">${tr('Safari ne peut pas se connecter à un home trainer : Apple n’y a pas mis le Bluetooth web, et aucun réglage ne l’active. Chrome et Edge le font, sur ce même Mac.')}</p>
  </div>
  <div class="bg-act">
    <ol class="bg-steps">
      <li>${tr('Copie l’adresse de cette page.')}</li>
      <li>${tr('Ouvre-la dans Chrome ou Edge. Tu ne les as pas ? Ils sont gratuits.')}</li>
    </ol>
    ${LINK}
    <div class="bg-get">
      <a class="bg-browser" href="${CHROME_URL}" target="_blank" rel="noopener">${tr('Télécharger Chrome')}</a>
      <a class="bg-browser" href="${EDGE_URL}" target="_blank" rel="noopener">${tr('Télécharger Edge')}</a>
    </div>
  </div>
</div>`;

const BLUEFY = `
<div class="bg-card">
  <div class="bg-intro">
    <p class="bg-eyebrow">${tr('Ma Moulinette')}</p>
    <h1 id="bg-title" class="bg-title">${tr('Ouvre Ma Moulinette dans Bluefy')}</h1>
    <p class="bg-text">${tr('Sur iPad et iPhone, Safari, Chrome et Edge ne peuvent pas se connecter à un home trainer : Apple ne leur donne pas le Bluetooth. Bluefy, un navigateur gratuit, l’a.')}</p>
  </div>
  <div class="bg-act">
    <div class="bg-get bg-get-first">
      <a class="bg-store" data-g="open">${tr('Ouvrir dans Bluefy')}</a>
      <a class="bg-browser" data-g="store" target="_blank" rel="noopener">${tr('Installer Bluefy')}</a>
    </div>
    <p class="bg-hint">${tr('Rien ne s’ouvre ? Installe Bluefy, puis reviens toucher «&nbsp;Ouvrir&nbsp;».')}</p>
    ${LINK}
    <p class="bg-alt">${tr('Rester dans Safari (iOS 26.2 ou plus) : installe l’extension gratuite <a data-g="beacio" target="_blank" rel="noopener">beacio</a>, d’un autre éditeur, active-la pour ce site, puis recharge la page.')}</p>
  </div>
</div>`;

const COPIED: Record<GateTarget, string> = {
  chrome: tr('Adresse copiée : colle-la dans la barre d’adresse de Chrome ou d’Edge.'),
  bluefy: tr('Adresse copiée : colle-la dans la barre d’adresse de Bluefy.'),
};
const COPY_FALLBACK: Record<GateTarget, string> = {
  chrome: tr('Copie impossible ici : l’adresse est sélectionnée, fais ⌘ C.'),
  bluefy: tr('Copie impossible ici : touche l’adresse, puis « Copier ».'),
};

export function showBrowserGate(
  dialog: HTMLDialogElement,
  target: GateTarget,
  url: string,
  links: GateLinks,
  clipboard: Pick<Clipboard, 'writeText'> | undefined,
): void {
  dialog.className = 'bg';
  dialog.dataset.target = target;
  dialog.setAttribute('aria-labelledby', 'bg-title');
  dialog.innerHTML = target === 'chrome' ? CHROME : BLUEFY;
  const g = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(`[data-g="${key}"]`);
  g('store')?.setAttribute('href', links.bluefy);
  g('open')?.setAttribute('href', links.bluefyOpen);
  g('beacio')?.setAttribute('href', links.beacio);
  const field = g<HTMLInputElement>('url')!;
  field.value = url;
  field.addEventListener('focus', () => field.select());

  g('copy')!.addEventListener('click', async () => {
    try {
      if (!clipboard) throw new Error('presse-papiers absent');
      await clipboard.writeText(url);
      g('done')!.textContent = COPIED[target];
    } catch {
      field.focus();
      g('done')!.textContent = COPY_FALLBACK[target];
    }
  });

  // Pas d'issue. Échap ne se laisse pas toujours retenir (les navigateurs laissent fermer une boîte sans geste récent du
  // visiteur) : fermé quand même, l'écran se rouvre aussitôt.
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  dialog.addEventListener('close', () => dialog.showModal());
  dialog.showModal();
  (g('open') ?? g('copy'))!.focus();
}
