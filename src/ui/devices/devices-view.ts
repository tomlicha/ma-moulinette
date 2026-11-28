import './garage.css';
import type { RecallStatus } from '../../app/device-manager';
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
}

/** État affiché sur la pastille de chaque affiche. */
const stateLabel = (s: ConnectionState) =>
  s === 'connected' ? 'Connecté' : s === 'connecting' ? 'Connexion…' : s === 'error' ? 'Erreur de connexion' : 'Non connecté';

const RECALL_NOTE: Record<Exclude<RecallStatus['kind'], 'reconnecting'>, string> = {
  'first-use': 'Tes appareils seront reconnus aux prochains lancements.',
  unavailable: 'Ce navigateur ne retrouve pas les appareils seul : touche « Reconnecter ».',
  searching: 'Reconnexion automatique aux appareils connus…',
  failed: 'Reconnexion automatique impossible : touche « Reconnecter ».',
  'permissions-lost': 'Les autorisations Bluetooth de ce site ont été effacées : touche « Reconnecter ».',
};

/**
 * L'écran Appareils, « Ton garage » (docs/design/accueil-appareils.md) : une affiche par appareil (trainer, capteur
 * cardiaque), avec son état, son nom, une consigne et les seuls boutons utiles dans cet état ; le pilotage du trainer ;
 * l'aide « Ton trainer n'apparaît pas ? ». Écran de configuration du matériel : sa seule sortie est « Accueil ».
 * Il ne connecte rien : il demande (`DevicesViewActions`). Le trainer simulé n'est proposé que si `simulator` le permet.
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
  private model: DevicesViewModel | undefined;

  /** Bouton « Trainer simulé » proposé (domain/devices/simulator-access.ts) ; redessiner après un changement. */
  simulator: boolean = import.meta.env.DEV;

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
    for (const role of ['trainer', 'hr'] as const) {
      byId(`forget-${role}`).addEventListener('click', () => {
        const known = this.model?.[role].known;
        if (!known || !confirm(`Oublier « ${known.name} » ? Il ne sera plus reconnecté au lancement.`)) return;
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

  setForcedProtocol(protocol: ControlProtocol | undefined): void {
    this.protocol.value = protocol ?? '';
  }

  /** Redessine les deux affiches d'après l'état des appareils. */
  render(m: DevicesViewModel): void {
    this.model = m;
    const t = m.trainer.known;
    const h = m.hr.known;
    const trainer = poster('trainer', m.trainer);
    const hr = poster('hr', m.hr);
    this.paint('trainer', trainer);
    this.paint('hr', hr);
    const relayed = heartRateByTrainer(m.hr);
    this.hrState.textContent = relayed ? 'Par le trainer' : stateLabel(m.hr.state);
    this.hrState.dataset.s = relayed ? 'connected' : m.hr.state;
    const title = garageTitle(trainer, hr);
    byId('garage-kicker').textContent = title.kicker;
    byId('dev-title').textContent = title.title;

    const busyT = m.trainer.state === 'connected' || (m.trainer.state === 'connecting' && !m.trainer.waiting);
    const busyH = m.hr.state === 'connected' || (m.hr.state === 'connecting' && !m.hr.waiting);
    this.connectBle.textContent = trainer.connectLabel;
    this.connectHr.textContent = hr.connectLabel;
    const bt = m.bluetooth.available;
    const noBt = m.bluetooth.hint;
    const trainerBusy =
      m.trainer.state === 'connected' ? 'Un trainer est déjà connecté : déconnecte-le d’abord pour en changer.' : 'Connexion du trainer en cours…';
    const hrBusy = m.hr.state === 'connected' ? 'Un capteur est déjà connecté : déconnecte-le d’abord pour en changer.' : 'Connexion du capteur en cours…';
    setBlocked(this.connectBle, !bt ? noBt : busyT ? trainerBusy : undefined);
    setBlocked(this.connectHr, !bt ? noBt : busyH ? hrBusy : undefined);
    setBlocked(this.connectSim, busyT ? trainerBusy : undefined);
    // Seulement les boutons utiles dans l'état courant : branché, il ne reste que « Déconnecter ».
    const liveT = m.trainer.state === 'connected';
    const liveH = m.hr.state === 'connected';
    this.connectBle.hidden = liveT;
    this.connectSim.hidden = liveT || !this.simulator;
    this.disconnectBtn.hidden = !liveT;
    this.connectHr.hidden = liveH;
    this.disconnectHr.hidden = !liveH;
    this.connectBleOther.hidden = !t || liveT;
    setBlocked(this.connectBleOther, !bt ? noBt : busyT ? trainerBusy : undefined);
    this.connectHrOther.hidden = !h || liveH;
    setBlocked(this.connectHrOther, !bt ? noBt : busyH ? hrBusy : undefined);
    byId<HTMLButtonElement>('forget-trainer').hidden = !t || liveT;
    byId<HTMLButtonElement>('forget-hr').hidden = !h || liveH;
    setBlocked(this.disconnectHr, liveH ? undefined : 'Aucun capteur connecté.');
    // Le menu de la sortie rappelle de connecter le trainer tant qu'il ne l'est pas.
    byId('sortie-hint').hidden = liveT;

    const statuses = {
      trainer: { state: m.trainer.state, name: trainer.look === 'empty' ? undefined : trainer.name, detail: liveT ? controlModes(m.trainer.capabilities) : undefined },
      hr: { state: relayed ? ('connected' as const) : m.hr.state, name: hr.look === 'empty' ? undefined : hr.name },
    };
    for (const d of this.statusDisplays) d.update(statuses);
  }

  /** Une affiche : son aspect (dessin plein, voilé ou en silhouette), son nom et sa consigne. */
  private paint(role: DeviceRole, p: Poster): void {
    const card = byId(role === 'trainer' ? 'card-trainer' : 'card-hr');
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
    setBlocked(this.disconnectBtn, s === 'connected' ? undefined : 'Aucun trainer connecté.');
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
    const range = c.powerRange ? `, jusqu’à ${c.powerRange.max} W` : '';
    const model = id ? `${id.profile.label}${id.info.firmware ? ` (firmware ${id.info.firmware})` : ''} · pilotage ${id.protocol ? PROTOCOL_LABEL[id.protocol] : 'aucun'}` : '';
    caps.title = `${model}${range}`;
    byId('trainer-advice').textContent = id?.advice ?? '';
  }

  /** Où en est la reconnexion automatique du lancement, sous le titre. */
  showRecall(status: RecallStatus): void {
    byId('recall-note').textContent =
      status.kind === 'reconnecting' ? `Reconnexion automatique : ${status.names.join(', ')}. Allume-les si ce n'est pas déjà fait.` : RECALL_NOTE[status.kind];
  }

  /** Bluetooth est-il disponible ici ? Sous le titre, avec la reconnexion. */
  showSupport(text: string): void {
    byId('support').textContent = text;
  }
}
