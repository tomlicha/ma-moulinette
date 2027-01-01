import { tr } from '../../shared/i18n/tr';
import type { ExportPlatform, RideExport } from '../../app/ride-export';
import { LOG_PLATFORMS, LOG_PLATFORM_LABEL, type LogPlatformId } from '../../domain/workout/log-platforms';
import { setBlocked } from '../shared/blocked';

/** Ce que l'export demande au navigateur : fenêtre de connexion, saisie de la clé, téléchargement. */
export const browserExportPlatform: ExportPlatform = {
  askOwnerKey: (current) => window.prompt(tr('Clé d’accès Ma Moulinette (nécessaire pour envoyer à Strava)'), current),
  openLoginWindow: () => window.open('', 'strava-login', 'width=520,height=720'),
  saveFile(name, bytes) {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000); // libérer tout de suite peut interrompre le téléchargement sur certains navigateurs
  },
};

const NOTHING = tr('Rien à exporter pour l’instant : l’enregistrement démarre dès qu’un trainer connecté envoie des mesures.');

/** Les boutons de l'export (fichier FIT, envoi à Strava et aux carnets) : ils se redessinent quand l'export change, et lui passent les clics. */
export class ExportButtons {
  constructor(
    private readonly exporter: RideExport,
    private readonly fit: HTMLButtonElement,
    private readonly strava: HTMLButtonElement,
    private readonly platforms: Record<LogPlatformId, HTMLButtonElement>,
  ) {
    exporter.on('changed', () => this.render());
    fit.addEventListener('click', () => void exporter.downloadFit());
    strava.addEventListener('click', () => void exporter.sendToStrava());
    // Compte non relié : le bouton mène à la fenêtre de connexion du menu plutôt que d'échouer.
    for (const id of LOG_PLATFORMS) {
      platforms[id].addEventListener('click', () => {
        if (exporter.platform(id) === 'login') window.dispatchEvent(new Event(`mm:${id}-open`));
        else void exporter.sendToPlatform(id);
      });
    }
  }

  private render(): void {
    const s = this.exporter.status();
    setBlocked(this.fit, s.busy ? tr('Export en cours…') : s.samples === 0 && s.frozenSamples === undefined ? NOTHING : undefined);
    this.fit.textContent =
      s.frozenSamples !== undefined
        ? tr('Exporter FIT ({samples} s)', { samples: s.frozenSamples })
        : s.samples
          ? s.paused ? tr('Exporter FIT ({samples} s, en pause)', { samples: s.samples }) : tr('Exporter FIT ({samples} s)', { samples: s.samples })
          : tr('Exporter FIT');
    this.strava.hidden = !s.stravaConfigured;
    setBlocked(this.strava, s.busy ? tr('Envoi en cours…') : s.samples === 0 && !s.kept && s.frozenSamples === undefined ? NOTHING : undefined);
    this.strava.textContent = s.samples === 0 && s.kept ? tr('Réessayer l’envoi à Strava') : tr('Envoyer à Strava');
    for (const id of LOG_PLATFORMS) {
      const button = this.platforms[id];
      const { readiness, kept } = s.platforms[id];
      const label = LOG_PLATFORM_LABEL[id];
      button.hidden = readiness === 'none';
      const toLink = readiness === 'login';
      setBlocked(button, !toLink && s.busy ? tr('Envoi en cours…') : !toLink && s.samples === 0 && !kept && s.frozenSamples === undefined ? NOTHING : undefined);
      button.textContent = toLink ? tr('Connecter {label}', { label }) : s.samples === 0 && kept ? tr('Réessayer l’envoi à {label}', { label }) : tr('Envoyer à {label}', { label });
    }
  }
}
