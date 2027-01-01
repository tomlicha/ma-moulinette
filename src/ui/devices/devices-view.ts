import { tr } from '../../shared/i18n/tr';
import { offersSimulator } from '../../domain/devices/simulator-access';
import './garage.css';
import type { RecallStatus, RunRole } from '../../app/device-manager';
import type { Sport } from '../../app/settings-store';
import type { DeviceRole } from '../../infra/sensors/device-registry';
import type { WebBluetoothTrainer } from '../../infra/sensors/ble/web-bluetooth';
import { PROTOCOL_LABEL, type ControlProtocol } from '../../infra/sensors/protocols/trainer-profiles';
import type { ConnectionState, TrainerCapabilities } from '../../infra/sensors/types';
import { controlModes, type RadarDevice, type RadarRole } from '../ride/radar-model';
import { setBlocked } from '../shared/blocked';
import { byId } from '../shared/dom';
import { garageTitle, heartRateByTrainer, modeChips, poster, type DeviceModel, type Poster } from './garage-model';

export type { DeviceModel } from './garage-model';

export interface DevicesViewModel {
  trainer: DeviceModel & { capabilities: TrainerCapabilities | undefined };
  hr: DeviceModel;
  /** Course à pied : ce que le tapis et le capteur de foulée branchés savent faire, en pastilles. */
  treadmill: DeviceModel & { chips: string[] };
  footpod: DeviceModel & { chips: string[] };
  bluetooth: {
    available: boolean;
    /** Ce qu'il faut dire quand le navigateur n'a pas de Bluetooth. */
    hint: string;
  };
}

/** Ailleurs que sur cet écran, l'état des appareils en bref (pastilles Trainer et Cardio de l'accueil). */
export interface DeviceStatusDisplay {
  update(devices: Record<RadarRole, RadarDevice>): void;
}

/** Ce que le coureur peut demander sur l'écran Appareils. */
export interface DevicesViewActions {
  /** `useKnown` : se limiter au dernier appareil connu (sinon, le sélecteur propose tous les appareils). */
  connectTrainer(useKnown: boolean): void;
  connectSimulator(): void;
  disconnectTrainer(): void;
  connectHeartRate(useKnown: boolean): void;
  disconnectHeartRate(): void;
  forget(role: DeviceRole): void;
  /** Le coureur impose un protocole de pilotage (`undefined` : choix automatique selon le modèle du trainer). */
  protocolChanged(protocol: ControlProtocol | undefined): void;
  /** Tapis ou capteur de foulée : chercher (`useKnown` comme pour le trainer), débrancher. */
  connectRun(role: RunRole, useKnown: boolean): void;
  connectSimulatedTreadmill(): void;
  disconnectRun(role: RunRole): void;
  /** Le coureur passe du vélo à la course à pied, ou l'inverse. */
  sportChanged(sport: Sport): void;
}

/** Le lien d'aide et le titre de sa fenêtre, selon le sport montré. */
const HELP_TITLE: Record<Sport, string> = { bike: tr("Ton trainer n'apparaît pas ?"), run: tr("Ton tapis n'apparaît pas ?") };

/** Pourquoi un bouton du tapis ou du capteur de foulée est bloqué : les mêmes mots pour les deux. */
const RUN_BUSY = {
  connected: tr('Déjà connecté : déconnecte-le d’abord pour en changer.'),
  connecting: tr('Connexion en cours…'),
  none: tr('Rien à déconnecter.'),
};

/** État affiché sur la pastille de chaque affiche. */
const stateLabel = (s: ConnectionState) =>
  s === 'connected' ? tr('Connecté') : s === 'connecting' ? tr('Connexion…') : s === 'error' ? tr('Erreur de connexion') : tr('Non connecté');

const RECALL_NOTE: Record<Exclude<RecallStatus['kind'], 'reconnecting'>, string> = {
  'first-use': tr('Tes appareils seront reconnus aux prochains lancements.'),
  unavailable: tr('Ce navigateur ne retrouve pas les appareils seul : touche « Reconnecter ».'),
  searching: tr('Reconnexion automatique aux appareils connus…'),
  failed: tr('Reconnexion automatique impossible : touche « Reconnecter ».'),
  'permissions-lost': tr('Les autorisations Bluetooth de ce site ont été effacées : touche « Reconnecter ».'),
};

/**
 * L'écran Appareils, « Ton garage » (docs/design/accueil-appareils.md) : une affiche par appareil (trainer, capteur
 * cardiaque ; tapis et capteur de foulée côté course à pied), avec son état, son nom, une consigne et les seuls boutons
 * utiles dans cet état ; le pilotage du trainer ; l'aide « Ton trainer n'apparaît pas ? ». Écran de configuration du
 * matériel : sa seule sortie est « Accueil ». Il ne connecte rien : il demande (`DevicesViewActions`). Le trainer et le
 * tapis simulés ne sont proposés que si `simulator` le permet.
 */
export class DevicesView {
  private readonly trainerState = byId('state');
  private readonly hrState = byId('state-hr');
  private readonly connectBle = byId<HTMLButtonElement>('connect-ble');
  private readonly connectSim = byId<HTMLButtonElement>('connect-sim');
  private readonly disconnectBtn = byId<HTMLButtonElement>('disconnect');
  private readonly connectHr = byId<HTMLButtonElement>('connect-hr');
  private readonly disconnectHr = byId<HTMLButtonElement>('disconnect-hr');
  private readonly connectBleOther = byId<HTMLButtonElement>('connect-ble-other');
  private readonly connectHrOther = byId<HTMLButtonElement>('connect-hr-other');
  private readonly protocol = byId<HTMLSelectElement>('trainer-protocol');
  private readonly help = byId<HTMLDialogElement>('garage-help');
  private readonly garage = document.querySelector<HTMLElement>('.garage')!;
  /** Les interrupteurs Vélo | Course : celui d'ici et celui de l'accueil. */
  private readonly sportButtons = document.querySelectorAll<HTMLButtonElement>('.sport-pick button');
  private model: DevicesViewModel | undefined;
  private chosenSport: Sport = 'bike';

  /** Boutons « Trainer simulé » et « Tapis simulé » proposés (domain/devices/simulator-access.ts) ; redessiner après un changement. */
  simulator: boolean = offersSimulator(import.meta.env.DEV, location.hostname);

  /**
   * « Mode démo » : le trainer simulé seul, dans l'application iPhone et iPad, pour qui n'a pas de home trainer sous la
   * main (dont l'examinateur de l'App Store). Redessiner après un changement.
   */
  demo = false;

  constructor(
    private readonly statusDisplays: readonly DeviceStatusDisplay[],
    private readonly actions: DevicesViewActions,
  ) {
    this.connectHr.addEventListener('click', () => actions.connectHeartRate(true));
    this.connectHrOther.addEventListener('click', () => actions.connectHeartRate(false));
    this.disconnectHr.addEventListener('click', () => actions.disconnectHeartRate());
    this.connectBle.addEventListener('click', () => actions.connectTrainer(true));
    this.connectBleOther.addEventListener('click', () => actions.connectTrainer(false));
    this.connectSim.addEventListener('click', () => actions.connectSimulator());
    this.disconnectBtn.addEventListener('click', () => actions.disconnectTrainer());
    for (const role of ['treadmill', 'footpod'] as const) {
      byId(`connect-${role}`).addEventListener('click', () => actions.connectRun(role, true));
      byId(`connect-${role}-other`).addEventListener('click', () => actions.connectRun(role, false));
      byId(`disconnect-${role}`).addEventListener('click', () => actions.disconnectRun(role));
    }
    byId('connect-treadmill-sim').addEventListener('click', () => actions.connectSimulatedTreadmill());
    this.sportButtons.forEach((b) => b.addEventListener('click', () => this.chooseSport(b.dataset.sport as Sport)));
    for (const role of ['trainer', 'hr', 'treadmill', 'footpod'] as const) {
      byId(`forget-${role}`).addEventListener('click', () => {
        const known = this.model?.[role].known;
        if (!known || !confirm(tr('Oublier « {name} » ? Il ne sera plus reconnecté au lancement.', { name: known.name }))) return;
        actions.forget(role);
      });
    }
    this.protocol.addEventListener('change', () => actions.protocolChanged(this.forcedProtocol));
    // L'aide : un lien sous le titre (ordinateur), un « ? » dans l'en-tête (téléphone).
    for (const id of ['garage-help-open', 'garage-help-icon']) byId(id).addEventListener('click', () => this.help.showModal());
    this.help.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.help.close()));
    this.help.addEventListener('click', (e) => e.target === this.help && this.help.close());
  }

  /** Protocole de pilotage imposé depuis l'affiche du trainer ; `undefined` : choix automatique selon le modèle. */
  get forcedProtocol(): ControlProtocol | undefined {
    return (this.protocol.value || undefined) as ControlProtocol | undefined;
  }

  /** Le sport montré : celui choisi dans le garage. */
  get sport(): Sport {
    return this.chosenSport;
  }

  /** Un autre sport : par un interrupteur, un objet du garage, ou un appareil qui se connecte. */
  chooseSport(sport: Sport): void {
    if (sport === this.chosenSport) return;
    this.setSport(sport);
    this.actions.sportChanged(sport);
    if (this.model) this.render(this.model);
  }

  /** Le sport retenu (réglage de l'appareil), sans le signaler comme un geste du coureur. */
  setSport(sport: Sport): void {
    this.chosenSport = sport;
    this.sportButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sport === sport)));
  }

  setForcedProtocol(protocol: ControlProtocol | undefined): void {
    this.protocol.value = protocol ?? '';
  }

  /** Redessine les affiches d'après l'état des appareils : celles du vélo, ou celles de la course à pied. */
  render(m: DevicesViewModel): void {
    this.model = m;
    const sport = this.sport;
    this.garage.dataset.sport = sport;
    const t = m.trainer.known;
    const h = m.hr.known;
    const trainer = poster('trainer', m.trainer);
    const hr = poster('hr', m.hr);
    this.paint('trainer', trainer);
    this.paint('hr', hr);
    const run = { treadmill: this.renderRun('treadmill', m), footpod: this.renderRun('footpod', m) };
    const relayed = heartRateByTrainer(m.hr);
    this.hrState.textContent = relayed ? tr('Par le trainer') : stateLabel(m.hr.state);
    this.hrState.dataset.s = relayed ? 'connected' : m.hr.state;
    const title = sport === 'run' ? garageTitle(run.treadmill, run.footpod, hr) : garageTitle(trainer, hr);
    byId('garage-kicker').textContent = title.kicker;
    byId('dev-title').textContent = title.title;
    // L'aide parle de l'appareil du sport montré : le lien, le « ? » du téléphone et le titre de la fenêtre.
    const help = HELP_TITLE[sport];
    byId('garage-help-open').textContent = help;
    byId('garage-help-icon').setAttribute('aria-label', tr('Aide : {help}', { help: `${help.charAt(0).toLowerCase()}${help.slice(1)}` }));
    byId('garage-help-title').textContent = help;

    const busyT = m.trainer.state === 'connected' || (m.trainer.state === 'connecting' && !m.trainer.waiting);
    const busyH = m.hr.state === 'connected' || (m.hr.state === 'connecting' && !m.hr.waiting);
    this.connectBle.textContent = trainer.connectLabel;
    this.connectHr.textContent = hr.connectLabel;
    const bt = m.bluetooth.available;
    const noBt = m.bluetooth.hint;
    const trainerBusy =
      m.trainer.state === 'connected' ? tr('Un trainer est déjà connecté : déconnecte-le d’abord pour en changer.') : tr('Connexion du trainer en cours…');
    const hrBusy = m.hr.state === 'connected' ? tr('Un capteur est déjà connecté : déconnecte-le d’abord pour en changer.') : tr('Connexion du capteur en cours…');
    setBlocked(this.connectBle, !bt ? noBt : busyT ? trainerBusy : undefined);
    setBlocked(this.connectHr, !bt ? noBt : busyH ? hrBusy : undefined);
    setBlocked(this.connectSim, busyT ? trainerBusy : undefined);
    // Seulement les boutons utiles dans l'état courant : branché, il ne reste que « Déconnecter ».
    const liveT = m.trainer.state === 'connected';
    const liveH = m.hr.state === 'connected';
    this.connectBle.hidden = liveT;
    this.connectSim.hidden = liveT || !(this.simulator || this.demo);
    this.connectSim.textContent = this.demo ? tr('Mode démo (sans home trainer)') : tr('Trainer simulé');
    this.disconnectBtn.hidden = !liveT;
    this.connectHr.hidden = liveH;
    this.disconnectHr.hidden = !liveH;
    this.connectBleOther.hidden = !t || liveT;
    setBlocked(this.connectBleOther, !bt ? noBt : busyT ? trainerBusy : undefined);
    this.connectHrOther.hidden = !h || liveH;
    setBlocked(this.connectHrOther, !bt ? noBt : busyH ? hrBusy : undefined);
    byId<HTMLButtonElement>('forget-trainer').hidden = !t || liveT;
    byId<HTMLButtonElement>('forget-hr').hidden = !h || liveH;
    setBlocked(this.disconnectHr, liveH ? undefined : tr('Aucun capteur connecté.'));
    // Le menu de la sortie rappelle de connecter le trainer tant qu'il ne l'est pas.
    byId('sortie-hint').hidden = liveT;

    const statuses = {
      trainer: { state: m.trainer.state, name: trainer.look === 'empty' ? undefined : trainer.name, detail: liveT ? controlModes(m.trainer.capabilities) : undefined },
      hr: { state: relayed ? ('connected' as const) : m.hr.state, name: hr.look === 'empty' ? undefined : hr.name },
    };
    for (const d of this.statusDisplays) d.update(statuses);
  }

  /** L'affiche du tapis ou du capteur de foulée : aspect, état, pastilles et boutons utiles dans cet état. */
  private renderRun(role: RunRole, m: DevicesViewModel): Poster {
    const d = m[role];
    const p = poster(role, d);
    this.paint(role, p);
    const state = byId(`state-${role}`);
    state.dataset.s = d.state;
    state.textContent = stateLabel(d.state);
    const live = d.state === 'connected';
    const busy = live || (d.state === 'connecting' && !d.waiting);
    const blocked = !m.bluetooth.available ? m.bluetooth.hint : busy ? RUN_BUSY[live ? 'connected' : 'connecting'] : undefined;
    const connect = byId<HTMLButtonElement>(`connect-${role}`);
    connect.textContent = p.connectLabel;
    connect.hidden = live;
    setBlocked(connect, blocked);
    const other = byId<HTMLButtonElement>(`connect-${role}-other`);
    other.hidden = !d.known || live;
    setBlocked(other, blocked);
    const disconnect = byId<HTMLButtonElement>(`disconnect-${role}`);
    disconnect.hidden = !live;
    setBlocked(disconnect, live ? undefined : RUN_BUSY.none);
    byId<HTMLButtonElement>(`forget-${role}`).hidden = !d.known || live;
    if (role === 'treadmill') {
      const sim = byId<HTMLButtonElement>('connect-treadmill-sim');
      sim.hidden = live || !this.simulator;
      setBlocked(sim, busy ? RUN_BUSY[live ? 'connected' : 'connecting'] : undefined);
    }
    byId(`${role}-caps`).replaceChildren(
      ...d.chips.map((label) => {
        const chip = document.createElement('span');
        chip.className = 'mode-chip';
        chip.textContent = label;
        return chip;
      }),
    );
    return p;
  }

  /** Une affiche : son aspect (dessin plein, voilé ou en silhouette), son nom et sa consigne. */
  private paint(role: Exclude<DeviceRole, 'cadence' | 'power'>, p: Poster): void {
    const card = byId(`card-${role}`);
    card.dataset.look = p.look;
    card.dataset.s = this.model?.[role].state ?? 'disconnected';
    byId(`${role}-known`).textContent = p.name;
    byId(`${role}-hint`).textContent = p.hint;
  }

  /** État du trainer, tel qu'il s'affiche sur son affiche (avec le détail en info-bulle). */
  showTrainerState(s: ConnectionState, detail: string | undefined): void {
    this.trainerState.dataset.s = s;
    this.trainerState.textContent = stateLabel(s);
    this.trainerState.title = detail ?? '';
    setBlocked(this.disconnectBtn, s === 'connected' ? undefined : tr('Aucun trainer connecté.'));
  }

  showHeartRateState(s: ConnectionState, detail: string | undefined): void {
    this.hrState.dataset.s = s;
    this.hrState.textContent = stateLabel(s);
    this.hrState.title = detail ?? '';
  }

  /** Ce que le trainer branché sait faire, en pastilles (ERG, SIM) ; le modèle et le pilotage retenu en info-bulle, le conseil en clair. */
  showCapabilities(c: TrainerCapabilities, id: NonNullable<WebBluetoothTrainer['identity']> | undefined): void {
    const caps = byId('caps');
    caps.replaceChildren(
      ...modeChips(c).map((mode) => {
        const chip = document.createElement('span');
        chip.className = 'mode-chip';
        chip.textContent = mode;
        return chip;
      }),
    );
    const range = c.powerRange ? `, ${tr('jusqu’à {max} W', { max: c.powerRange.max })}` : '';
    const model = id ? `${id.profile.label}${id.info.firmware ? ` (firmware ${id.info.firmware})` : ''} · ${tr('pilotage {protocol}', { protocol: id.protocol ? PROTOCOL_LABEL[id.protocol] : tr('aucun') })}` : '';
    caps.title = `${model}${range}`;
    byId('trainer-advice').textContent = id?.advice ?? '';
  }

  /** Où en est la reconnexion automatique du lancement, sous le titre. */
  showRecall(status: RecallStatus): void {
    byId('recall-note').textContent =
      status.kind === 'reconnecting' ? tr('Reconnexion automatique : {names}. Allume-les si ce n’est pas déjà fait.', { names: status.names.join(', ') }) : RECALL_NOTE[status.kind];
  }

  /** Bluetooth est-il disponible ici ? Sous le titre, avec la reconnexion. */
  showSupport(text: string): void {
    byId('support').textContent = text;
  }
}
