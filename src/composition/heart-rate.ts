import { tr } from '../shared/i18n/tr';
import { HeartRateZones } from '../app/heart-rate-zones';
import { HR_SOURCE_NAME, type HrSource } from '../domain/hr/hr-zones';
import { fetchHrZones, HR_AUTHORIZE_URL, type HrZonesResult } from '../infra/net/hr-zones';
import { createHrZonesDialog } from '../ui/devices/hr-zones-view';
import type { Wiring } from './wiring';

const WHY: Record<Extract<HrZonesResult, { ok: false }>['reason'], string> = {
  authorize: tr('Il faut d’abord autoriser la lecture de tes zones.'),
  signin: tr('Connecte-toi d’abord avec Strava, depuis l’accueil.'),
  empty: tr('Aucune zone cardiaque trouvée : règle-les d’abord sur la plateforme.'),
  unavailable: tr('Import impossible pour l’instant : réessaie dans un moment.'),
};
/** Messages des fenêtres d'autorisation qui disent que l'accès est donné. */
const CONNECTED: Record<string, HrSource> = { 'intervals-connected': 'intervals', 'strava-connected': 'strava' };

/**
 * Les zones cardiaques, chargées à part : à la première ouverture de leur fenêtre, ou au lancement si le coureur en a
 * déjà (composition/devices.ts). Le HUD les lit par `w.hrZone`.
 */
export interface HeartRate {
  zones: HeartRateZones;
  /** Ouvre la fenêtre d'import ; `closed` : à sa fermeture. */
  open(closed?: () => void): void;
}

export function createHeartRate(w: Wiring): HeartRate {
  const zones = new HeartRateZones({ store: w.prefs, fetch: fetchHrZones, log: w.log, now: () => Date.now() });
  w.hrZone = (bpm, sport) => zones.label(bpm, sport);
  /** La plateforme dont on attend l'autorisation, pour reprendre l'import à son retour. */
  let awaited: HrSource | undefined;

  const dialog = createHrZonesDialog({
    import: (source) => void run(source),
    authorize: (source) => {
      awaited = source;
      const popup = window.open(HR_AUTHORIZE_URL[source], `${source}-zones`, 'popup,width=520,height=720');
      dialog.say(popup ? tr('Termine la connexion dans la fenêtre {n}.', { n: HR_SOURCE_NAME[source] }) : tr('Fenêtre bloquée par le navigateur : autorise-les, puis réessaie.'), source);
    },
    clear: () => {
      zones.clear();
      dialog.show(undefined);
      dialog.say('');
    },
  });

  async function run(source: HrSource) {
    dialog.busy(true);
    dialog.say(tr('Lecture de tes zones chez {n}…', { n: HR_SOURCE_NAME[source] }));
    const result = await zones.import(source);
    dialog.busy(false);
    dialog.show(zones.current());
    if (result.ok) dialog.say(source === 'strava' ? tr('Importées. Strava n’a qu’un jeu de zones : il vaut pour la course et le vélo. Elles sont relues tant que ton compte est relié.') : tr('Importées.'));
    else dialog.say(WHY[result.reason], result.reason === 'authorize' ? source : undefined);
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !awaited || CONNECTED[String(e.data)] !== awaited) return;
    const source = awaited;
    awaited = undefined;
    void run(source);
  });

  // Les zones venues de Strava sont relues une fois le compte connu, puis au retour sur la page : sept jours sans y
  // parvenir les effacent (app/heart-rate-zones.ts).
  const refresh = () => void zones.refresh().then((read) => read && dialog.show(zones.current()));
  void w.accountSettled.then(refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });

  return { zones, open: (closed) => dialog.open(zones.current(), closed) };
}
