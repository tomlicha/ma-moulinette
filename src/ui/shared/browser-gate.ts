import './browser-gate.css';

/**
 * L'écran qui remplace l'application dans Safari sur Mac : Safari n'a pas de Bluetooth web, on envoie le coureur vers
 * Chrome ou Edge sur le même Mac. Il n'a pas d'issue : ni croix, ni Échap. Il affiche et copie l'adresse, rien d'autre.
 */

const CHROME_URL = 'https://www.google.com/chrome/';
const EDGE_URL = 'https://www.microsoft.com/edge/download';

// Gabarit statique : l'adresse de la page passe par `value`.
const TEMPLATE = `
<div class="bg-card">
  <p class="bg-eyebrow">Ma Moulinette</p>
  <h1 id="bg-title" class="bg-title">Ouvre Ma Moulinette dans Chrome ou Edge</h1>
  <p class="bg-text">Safari ne peut pas se connecter à un home trainer : Apple n’y a pas mis le Bluetooth web, et aucun réglage ne l’active. Chrome et Edge le font, sur ce même Mac.</p>
  <ol class="bg-steps">
    <li>Copie l’adresse de cette page.</li>
    <li>Ouvre-la dans Chrome ou Edge. Tu ne les as pas ? Ils sont gratuits.</li>
  </ol>
  <div class="bg-link">
    <input class="bg-url" data-g="url" type="text" readonly aria-label="Adresse de Ma Moulinette" />
    <button class="bg-copy" type="button" data-g="copy">Copier l’adresse</button>
  </div>
  <p class="bg-done" data-g="done" role="status"></p>
  <div class="bg-get">
    <a class="bg-browser" href="${CHROME_URL}" target="_blank" rel="noopener">Télécharger Chrome</a>
    <a class="bg-browser" href="${EDGE_URL}" target="_blank" rel="noopener">Télécharger Edge</a>
  </div>
</div>`;

export function showBrowserGate(dialog: HTMLDialogElement, url: string, clipboard: Pick<Clipboard, 'writeText'> | undefined): void {
  dialog.className = 'bg';
  dialog.setAttribute('aria-labelledby', 'bg-title');
  dialog.innerHTML = TEMPLATE;
  const g = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(`[data-g="${key}"]`)!;
  const field = g<HTMLInputElement>('url');
  field.value = url;
  field.addEventListener('focus', () => field.select());

  g('copy').addEventListener('click', async () => {
    try {
      if (!clipboard) throw new Error('presse-papiers absent');
      await clipboard.writeText(url);
      g('done').textContent = 'Adresse copiée : colle-la dans la barre d’adresse de Chrome ou d’Edge.';
    } catch {
      field.focus();
      g('done').textContent = 'Copie impossible ici : l’adresse est sélectionnée, fais ⌘ C.';
    }
  });

  // Pas d'issue. Échap ne se laisse pas toujours retenir (les navigateurs laissent fermer une boîte sans geste récent du
  // visiteur) : fermé quand même, l'écran se rouvre aussitôt.
  dialog.addEventListener('cancel', (e) => e.preventDefault());
  dialog.addEventListener('close', () => dialog.showModal());
  dialog.showModal();
  g('copy').focus();
}
