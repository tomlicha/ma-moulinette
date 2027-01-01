import { tr } from '../../shared/i18n/tr';
import { GattDevice, writeChar } from './ble/gatt-device';
import { canonicalUUID } from './ble/uuid';
import { CLICK_MESSAGE, decodeClickFrame } from './protocols/zwift-click';
import {
  isZwiftRideOn,
  ZWIFT_CONTROL_CHAR,
  ZWIFT_DATA_CHAR,
  ZWIFT_RESPONSE_CHAR,
  ZWIFT_SERVICE,
  ZWIFT_SERVICE_SHORT,
  zwiftRideOn,
} from './protocols/zwift';
import { errMsg } from '../../shared/util/errors';

/** Identifiant Bluetooth de Zwift, et type d'appareil en tête de ses données d'annonce : Click, v2 droite et gauche. */
const ZWIFT_COMPANY = 0x094a;
const CLICK_TYPES = [0x09, 0x0a, 0x0b];
/** Trames différentes recopiées au journal, pour documenter le matériel réel sans le noyer. */
const MAX_LOGGED_FRAMES = 12;

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');

/**
 * Une manette Zwift Click (protocols/zwift-click.ts) : connexion, poignée de main, et un cran demandé à chaque appui.
 * Un bouton tenu ne compte qu'une fois. La reconnexion après une coupure (manette endormie, redémarrage de la v2) est
 * celle de `GattDevice`.
 */
export class ZwiftClick extends GattDevice {
  name = 'Zwift Click';
  protected readonly fallbackName = 'Zwift Click';

  /** Un appui : +1 vitesse plus dure, −1 plus facile. */
  onShift?: (by: 1 | -1) => void;
  onBattery?: (percent: number) => void;
  /** Attente d'une réponse à « RideOn » avant d'envoyer la forme de la v2. */
  handshakeTimeoutMs = 1500;

  private held = { up: false, down: false };
  private answered?: () => void;
  private readonly logged = new Set<string>();
  private readonly unknown = new Set<number>();

  protected requestOptions(): RequestDeviceOptions {
    return {
      filters: [
        { namePrefix: 'Zwift Click' },
        ...CLICK_TYPES.map((type) => ({ manufacturerData: [{ companyIdentifier: ZWIFT_COMPANY, dataPrefix: Uint8Array.of(type) }] })),
      ],
      optionalServices: [ZWIFT_SERVICE, ZWIFT_SERVICE_SHORT],
    };
  }

  protected override onLinkLost() {
    this.held = { up: false, down: false };
    this.answered = undefined;
  }

  protected async setup() {
    this.onLinkLost();
    const server = await this.connectGatt();
    const services = await server.getPrimaryServices();
    const wanted = [ZWIFT_SERVICE, ZWIFT_SERVICE_SHORT].map(canonicalUUID);
    const svc = services.find((s) => wanted.includes(canonicalUUID(s.uuid)));
    // Une v2 verrouillée par Zwift cache son service (d'après BikeControl).
    if (!svc) throw new Error(tr('service Zwift absent, manette verrouillée ? Ouvre-la une fois dans l’app Zwift'));

    const onFrame = (b: Uint8Array) => this.onFrame(b);
    await this.subscribe(await svc.getCharacteristic(ZWIFT_DATA_CHAR), 'Zwift Click', onFrame);
    await this.subscribe(await svc.getCharacteristic(ZWIFT_RESPONSE_CHAR), 'Zwift Click réponse', onFrame);
    const control = await svc.getCharacteristic(ZWIFT_CONTROL_CHAR);

    // « RideOn » seul d'abord (premier modèle) ; sans réponse, avec la suite qu'attend la v2.
    if (await this.hello(control, zwiftRideOn(false))) return;
    if (await this.hello(control, Uint8Array.from([...zwiftRideOn(false), 0x02, 0x03]))) return;
    // Sans réponse, les boutons arrivent peut-être quand même : on garde la manette et on le note.
    this.emit('log', `${this.name} : pas de réponse à « RideOn »`, 'error');
  }

  private async hello(control: BluetoothRemoteGATTCharacteristic, frame: Uint8Array<ArrayBuffer>): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reply = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), this.handshakeTimeoutMs);
      this.answered = () => resolve(true);
    });
    try {
      await writeChar(control, frame).catch((e) => this.emit('log', `${this.name} : « RideOn » non écrit (${errMsg(e)})`));
      return await reply;
    } finally {
      clearTimeout(timer);
      this.answered = undefined;
    }
  }

  private onFrame(b: Uint8Array) {
    this.logOnce(b);
    if (isZwiftRideOn(b)) return this.answered?.();
    const frame = decodeClickFrame(b);
    if (!frame) return this.noteUnknown(b);
    if (frame.kind === 'battery') return this.onBattery?.(frame.percent);
    const before = this.held;
    this.held = { up: frame.up, down: frame.down };
    if (frame.up && !before.up) this.onShift?.(1);
    if (frame.down && !before.down) this.onShift?.(-1);
  }

  /**
   * Un type de message qu'on ne sait pas lire, noté une fois par type pour compléter le décodage. Ce n'est pas une panne :
   * il part avec le rapport de la manette, envoyé après chaque connexion (`CogDiagnostics`).
   */
  private noteUnknown(b: Uint8Array) {
    const type = b[0];
    if (type === undefined || type === CLICK_MESSAGE.idle || this.unknown.has(type)) return;
    this.unknown.add(type);
    this.emit('log', `${this.name} : message inconnu, type 0x${type.toString(16).padStart(2, '0')} (${hex(b.subarray(0, 24))})`, 'info');
  }

  private logOnce(b: Uint8Array) {
    if (b[0] === CLICK_MESSAGE.idle || b[0] === CLICK_MESSAGE.battery || this.logged.size >= MAX_LOGGED_FRAMES) return;
    const text = hex(b);
    if (this.logged.has(text)) return;
    this.logged.add(text);
    this.emit('log', `${this.name} : trame ${text}`);
  }
}
