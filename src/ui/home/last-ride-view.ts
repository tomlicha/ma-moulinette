import { tr } from '../../shared/i18n/tr';
import type { LastRideBackup } from '../../app/last-ride-backup';
import { savedTargets, sendSavedEverywhere, type Destination, type SavedSend } from '../../app/last-ride-sync';
import type { RideExport } from '../../app/ride-export';
import type { SavedRide } from '../../domain/progress/last-ride';
import { LOG_PLATFORM_LABEL } from '../../domain/workout/log-platforms';
import { lastRideLabel } from './last-ride-label';
import './last-ride.css';

const SERVICE: Record<Destination, string> = { strava: 'Strava', ...LOG_PLATFORM_LABEL };

/** « Strava : envoyée · intervals.icu : déjà reçue ». */
function say({ to, outcome }: SavedSend): string {
  const done = () => ('duplicate' in outcome && outcome.duplicate ? tr('déjà reçue') : 'processing' in outcome && outcome.processing ? tr('reçue, en traitement') : tr('envoyée'));
  // Strava connaît déjà la sortie : le détail de sa réponse n'apprend rien.
  return `${SERVICE[to]} : ${outcome.ok ? done() : outcome.message.startsWith(tr('déjà envoyée')) ? tr('déjà envoyée') : outcome.message}`;
}

export interface LastRideViewDeps {
  backup: LastRideBackup;
  exporter: RideExport;
  /** La pastille de l'ancien menu. */
  chip: HTMLButtonElement;
  /** La ligne en bas de l'écran de l'ordinateur, au garage. */
  entry: HTMLButtonElement;
  dialog: HTMLDialogElement;
}

/**
 * « Dernière sortie » (dans l'ordinateur du garage, en pastille dans l'ancien menu) et sa fenêtre : télécharger le fichier ou le synchroniser. Elle affiche et
 * signale ; la sauvegarde est dans app/last-ride-backup.ts, les envois dans app/ride-export.ts.
 */
export function setupLastRide({ backup, exporter, chip, entry, dialog }: LastRideViewDeps): void {
  // Sans `name-dialog` : cette classe désigne la fenêtre du nom (ui/account/account-chip.ts), et celle-ci la précède dans la page.
  dialog.className = 'rider-dialog lastride-dialog';
  dialog.setAttribute('aria-labelledby', 'lastride-title');
  dialog.innerHTML = `
    <div class="rider-card name-card lastride-card">
      <div><span class="home-kicker">${tr('Sauvegarde')}</span><h2 id="lastride-title">${tr('Dernière sortie')}</h2></div>
      <p class="note" id="lastride-label"></p>
      <div class="lastride-actions">
        <button type="button" id="lastride-fit">${tr('Télécharger le FIT')}</button>
        <button type="button" class="secondary" id="lastride-sync"></button>
      </div>
      <p class="note lastride-status" id="lastride-status" role="status"></p>
      <div class="lastride-close"><button type="button" class="secondary" id="lastride-close" autofocus>${tr('Fermer')}</button></div>
    </div>`;

  const $ = <T extends HTMLElement>(id: string) => dialog.querySelector<T>(`#${id}`)!;
  const label = $('lastride-label');
  const status = $('lastride-status');
  const fit = $<HTMLButtonElement>('lastride-fit');
  const sync = $<HTMLButtonElement>('lastride-sync');
  /** La sortie chargée : sans elle, aucun envoi (la connexion à Strava doit s'ouvrir dans le geste, fichier en main). */
  let ride: SavedRide | undefined;
  let busy = false;
  let opened = 0;

  function render(): void {
    const off = !ride || busy;
    const targets = savedTargets(exporter);
    const login = targets.includes('strava') && exporter.strava() === 'login';
    fit.disabled = off;
    sync.disabled = off;
    sync.hidden = !targets.length;
    sync.textContent = `${login ? tr('Connecter Strava et synchroniser') : tr('Synchroniser')}\n${targets.map((to) => SERVICE[to]).join(' · ')}`;
  }

  async function open(): Promise<void> {
    const meta = backup.latest();
    if (!meta) return;
    const mine = ++opened;
    ride = undefined;
    label.textContent = lastRideLabel(meta);
    status.textContent = tr('Récupération du fichier…');
    render();
    dialog.showModal();
    const loaded = await backup.load().catch(() => undefined);
    if (mine !== opened) return;
    ride = loaded;
    if (loaded) label.textContent = lastRideLabel(loaded);
    status.textContent = loaded ? '' : tr('Impossible de récupérer le fichier. Vérifie ta connexion et réessaie.');
    render();
  }

  async function synchronise(r: SavedRide): Promise<void> {
    busy = true;
    render();
    // L'envoi part avant tout `await` : la fenêtre de connexion à Strava s'ouvre dans le geste.
    const sending = sendSavedEverywhere(exporter, r);
    status.textContent = tr('Synchronisation…');
    const sent = await sending;
    busy = false;
    status.textContent = sent.map(say).join(' · ');
    render();
  }

  for (const opener of [chip, entry]) {
    opener.addEventListener('click', () => {
      opener.focus({ preventScroll: true }); // la fenêtre fermée, le focus y revient (Safari ne le donne pas au toucher)
      void open();
    });
  }
  $('lastride-close').addEventListener('click', () => dialog.close());
  fit.addEventListener('click', () => {
    if (ride) void exporter.downloadSaved(ride).catch(() => (status.textContent = tr('Le téléchargement a échoué. Réessaie.')));
  });
  sync.addEventListener('click', () => {
    if (ride) void synchronise(ride);
  });
  exporter.on('changed', () => dialog.open && render());
  const show = () => {
    const meta = backup.latest();
    chip.hidden = entry.hidden = !meta;
    entry.querySelector('span')!.textContent = meta ? ` · ${lastRideLabel(meta)}` : '';
  };
  backup.on('changed', show);
  show();
}
