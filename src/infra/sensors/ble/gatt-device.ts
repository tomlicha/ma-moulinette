import { tr } from '../../../shared/i18n/tr';
import { browserUa, noBluetoothStatus } from './bluetooth-support';
import { Emitter } from '../emitter';
import { errMsg } from '../../../shared/util/errors';

export function webBluetoothAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

/** En attente d'un appareil, un essai raté noté sur tant : un capteur éteint ne doit pas remplir le journal à lui seul. */
const IDLE_FAILURES_PER_LINE = 20;

/** Copie les octets d'une valeur GATT : le `DataView` reçu peut être réutilisé par le navigateur. */
export const bytes = (dv: DataView) => new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength));

/** Le sélecteur Bluetooth fermé sans choisir d'appareil : un geste de l'utilisateur, pas une panne. */
export function isChooserCancelled(e: unknown): boolean {
  return e instanceof Error && e.name === 'NotFoundError' && /cancel/i.test(e.message);
}

/**
 * Écriture avec réponse si la caractéristique l'accepte ; sinon sans réponse (certains ports série BLE). Les navigateurs
 * à Bluetooth ajouté (Bluefy sur iPad) peuvent n'avoir que l'ancien `writeValue` : il sert de repli.
 */
export function writeChar(c: BluetoothRemoteGATTCharacteristic, data: Uint8Array<ArrayBuffer>): Promise<void> {
  const p = c.properties;
  const withoutResponse = !!p && !p.write && !!p.writeWithoutResponse;
  if (withoutResponse && typeof c.writeValueWithoutResponse === 'function') return c.writeValueWithoutResponse(data);
  if (!withoutResponse && typeof c.writeValueWithResponse === 'function') return c.writeValueWithResponse(data);
  return c.writeValue(data);
}

/**
 * Ce que dit un sélecteur Bluetooth qui échoue. Bluefy (iPad, iPhone) peut rejeter avec un simple nombre au lieu d'une
 * erreur (« 2 » constaté) : on garde le code pour le journal, dans une phrase que le coureur comprend.
 */
export function chooserFailure(e: unknown): string {
  return typeof e === 'number' ? tr('le navigateur a refusé la recherche Bluetooth (code {e})', { e }) : errMsg(e);
}

type ValueListener = (this: BluetoothRemoteGATTCharacteristic, ev: Event) => void;

/**
 * Socle commun des appareils Web Bluetooth (trainer, ceinture cardio) : choix de l'appareil, connexion,
 * reconnexion automatique après une coupure, abonnements aux notifications. Les sous-classes ne décrivent
 * que leurs services, dans `setup`.
 */
export abstract class GattDevice extends Emitter {
  abstract name: string;

  /** Pauses entre tentatives de reconnexion ; la dernière valeur se répète jusqu'à `reconnectTimeoutMs`. */
  reconnectDelaysMs = [0, 500, 1000, 2000, 3000];
  reconnectTimeoutMs = 60_000;
  /** Au-delà, une connexion GATT sans réponse est abandonnée : sous Windows, elle peut sinon rester pendante. */
  connectTimeoutMs = 20_000;
  /** Pause entre deux essais quand le navigateur ne sait pas signaler le retour de l'appareil. */
  idlePollMs = 5_000;
  /** Après tant d'essais de ce genre (environ cinq minutes), l'appareil est sans doute rangé : la pause passe à `idleSlowPollMs`. */
  idleFastPolls = 24;
  idleSlowPollMs = 30_000;

  protected device?: BluetoothDevice;
  private userDisconnect = false;
  private reconnecting = false;
  private waiting = false;
  private stopWaiting?: () => void;
  /** Pauses déjà faites dans l'attente en cours, sans signal possible de l'appareil. */
  private idlePolls = 0;
  /** `watchAdvertisements()` a déjà échoué : inutile de le redemander à chaque attente. */
  private advertisementsUnavailable = false;
  /**
   * Un écouteur par caractéristique. Selon le navigateur, une reconnexion rend les mêmes objets caractéristique :
   * sans cette table, chaque reconnexion ajouterait un écouteur et chaque notification serait traitée plusieurs fois.
   */
  private readonly listeners = new WeakMap<BluetoothRemoteGATTCharacteristic, ValueListener>();

  /** Options du sélecteur Bluetooth ; `nameHint` le limite aux appareils de ce nom. */
  protected abstract requestOptions(nameHint?: string): RequestDeviceOptions;
  /** Nom affiché quand l'appareil n'en donne pas. */
  protected abstract readonly fallbackName: string;
  /** Ouvre la session GATT et s'abonne aux mesures. Lève si l'appareil n'est pas utilisable. */
  protected abstract setup(): Promise<void>;
  /** Liaison perdue : oublier tout état propre à la session GATT. */
  protected onLinkLost(): void {}
  /** Reconnexion réussie : rejouer ce qui doit l'être (consigne ERG…). */
  protected async afterReconnect(): Promise<void> {}

  async connect(nameHint?: string): Promise<void> {
    if (!webBluetoothAvailable()) {
      const msg = noBluetoothStatus(browserUa());
      this.emit('state', 'error', msg);
      throw new Error(msg);
    }
    this.emit('state', 'connecting');
    let device: BluetoothDevice;
    try {
      device = await navigator.bluetooth.requestDevice(this.requestOptions(nameHint));
    } catch (e) {
      if (isChooserCancelled(e)) {
        this.emit('state', 'disconnected', 'aucun appareil choisi');
        return;
      }
      const message = chooserFailure(e);
      this.emit('state', 'error', message);
      throw typeof e === 'number' ? new Error(message) : e;
    }
    await this.open(device);
  }

  /**
   * Connexion à un appareil déjà choisi, par exemple retrouvé au lancement par `getDevices()` : pas de sélecteur,
   * donc pas de clic nécessaire. Avec `keepTrying`, un appareil éteint ou hors de portée est attendu pendant
   * `reconnectTimeoutMs` au lieu d'échouer aussitôt.
   */
  async connectDevice(device: BluetoothDevice, keepTrying = false): Promise<void> {
    this.emit('state', 'connecting', device.name ?? this.fallbackName);
    return this.open(device, keepTrying);
  }

  /** Identifiant de l'appareil pour cette origine, stable d'une session à l'autre : sert à le retrouver au lancement. */
  get deviceId(): string | undefined {
    return this.device?.id;
  }

  /**
   * Appareil injoignable (éteint, hors de portée) : on attend qu'il se signale, sans limite de durée.
   * L'état reste « connexion » mais rien n'est en cours : l'interface peut proposer d'en choisir un autre.
   */
  get waitingForDevice(): boolean {
    return this.waiting;
  }

  /** Appareil perdu et en attente de son signal : tente tout de suite de s'y reconnecter (retour au premier plan, toucher). */
  retryNow(): void {
    if (!this.waiting) return;
    this.idlePolls = 0; // le coureur est revenu : essais de nouveau rapprochés
    this.stopWaiting?.();
  }

  async disconnect(): Promise<void> {
    this.userDisconnect = true;
    this.stopWaiting?.();
    this.device?.gatt?.disconnect();
  }

  protected gatt(): BluetoothRemoteGATTServer {
    const gatt = this.device?.gatt;
    if (!gatt) throw new Error(tr('Appareil sans serveur GATT'));
    return gatt;
  }

  /** `gatt.connect()` borné par `connectTimeoutMs` ; la boucle de reconnexion annule ensuite l'essai pendant. */
  protected async connectGatt(): Promise<BluetoothRemoteGATTServer> {
    const gatt = this.gatt();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(tr('pas de réponse en {n} s', { n: Math.round(this.connectTimeoutMs / 1000) }))), this.connectTimeoutMs);
    });
    try {
      return await Promise.race([gatt.connect(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** S'abonne aux notifications de `c` ; un abonnement précédent sur le même objet est remplacé, jamais doublé. */
  protected async subscribe(c: BluetoothRemoteGATTCharacteristic, label: string, fn: (b: Uint8Array) => void) {
    const previous = this.listeners.get(c);
    if (previous) c.removeEventListener('characteristicvaluechanged', previous);
    const listener: ValueListener = () => {
      if (!c.value) return;
      const b = bytes(c.value);
      this.emit('raw', label, b);
      try {
        fn(b);
      } catch (e) {
        this.emit('log', `${label} : trame illisible (${errMsg(e)})`, 'error');
      }
    };
    this.listeners.set(c, listener);
    c.addEventListener('characteristicvaluechanged', listener);
    await c.startNotifications();
  }

  private async open(device: BluetoothDevice, keepTrying = false): Promise<void> {
    this.userDisconnect = false;
    if (this.device !== device) device.addEventListener('gattserverdisconnected', () => this.onDisconnected());
    this.device = device;
    this.name = device.name ?? this.fallbackName;
    try {
      await this.setup();
      this.emit('state', 'connected', this.name);
    } catch (e) {
      // Liaison coupée pendant la connexion : la boucle de reconnexion a déjà pris la suite. Annoncer un échec serait faux,
      // et en lancer une seconde doublerait les essais. C'est elle qui dira « abandonnée » si l'appareil ne revient pas.
      if (this.reconnecting) {
        this.emit('log', `${this.name} : liaison coupée pendant la connexion, nouveaux essais (${errMsg(e)})`);
        return;
      }
      if (keepTrying) {
        this.emit('log', `${this.name} pas encore joignable (${errMsg(e)})`);
        this.onLinkLost();
        this.device?.gatt?.disconnect(); // annule un essai resté pendant
        void this.reconnect('launch');
        return;
      }
      this.emit('state', 'error', errMsg(e));
      throw e;
    }
  }

  private onDisconnected() {
    if (this.reconnecting) return; // coupure provoquée par la boucle de reconnexion elle-même
    this.onLinkLost();
    this.emit('log', `${this.name} : GATT déconnecté`);
    if (this.userDisconnect) this.emit('state', 'disconnected');
    else void this.reconnect('drop');
  }

  /**
   * Reconnexion sans nouvelle sélection : Chrome garde l'autorisation tant que la page reste ouverte.
   * Après une coupure (`drop`), essais rapprochés pendant `reconnectTimeoutMs`, puis « reconnexion abandonnée » :
   * la sortie s'arrête. Dans les deux cas, on attend ensuite sans limite que l'appareil se signale de nouveau
   * (rallumé, revenu à portée) pour s'y reconnecter. Au lancement (`launch`), l'appareil est souvent encore
   * éteint : pas d'essais rapprochés, on attend directement son signal.
   */
  private async reconnect(cause: 'drop' | 'launch') {
    this.reconnecting = true;
    const started = performance.now();
    const quickUntil = cause === 'drop' ? started + this.reconnectTimeoutMs : started;
    let announce = true; // l'état « en attente » est à (re)publier : première attente, ou essai échoué après un signal
    let idleFailures = 0;
    this.idlePolls = 0;
    try {
      for (let attempt = 0; !this.userDisconnect; attempt++) {
        const quick = performance.now() < quickUntil;
        if (quick) {
          const delay = this.reconnectDelaysMs[Math.min(attempt, this.reconnectDelaysMs.length - 1)] ?? 0;
          if (delay) await new Promise((r) => setTimeout(r, delay));
          if (this.userDisconnect) break;
          this.emit('state', 'connecting', `reconnexion, essai ${attempt + 1}`);
        } else {
          this.waiting = true;
          if (announce) {
            announce = false;
            if (cause === 'drop') this.emit('state', 'error', 'reconnexion abandonnée');
            else this.emit('state', 'connecting', `en attente de ${this.name}`);
            this.emit('log', `${this.name} : en attente de son signal, reconnexion dès qu'il sera allumé`);
          }
          const woke = await this.waitUntilNearby();
          this.waiting = false;
          if (woke === 'stopped') break;
          if (woke === 'seen') {
            announce = true;
            this.emit('state', 'connecting', `${this.name} détecté`);
          }
        }
        try {
          await this.setup();
        } catch (e) {
          if (quick || idleFailures++ % IDLE_FAILURES_PER_LINE === 0) this.emit('log', `${this.name} : essai ${attempt + 1} échoué (${errMsg(e)})`);
          this.onLinkLost();
          this.device?.gatt?.disconnect(); // repart d'une session propre, et annule un essai resté pendant
          continue;
        }
        this.emit('log', `${this.name} : reconnecté en ${((performance.now() - started) / 1000).toFixed(1)} s`);
        this.emit('state', 'connected', this.name);
        await this.afterReconnect();
        return;
      }
      this.emit('state', 'disconnected');
    } finally {
      this.reconnecting = false;
      this.waiting = false;
    }
  }

  /**
   * Attend que l'appareil émette une annonce Bluetooth (`watchAdvertisements`, disponible là où `getDevices` l'est).
   * Sans cette API, simple pause avant l'essai suivant (`tick`) : `idlePollMs`, puis `idleSlowPollMs`. Rend `stopped` si l'attente est
   * interrompue par une déconnexion voulue.
   */
  private async waitUntilNearby(): Promise<'seen' | 'tick' | 'stopped'> {
    const device = this.device;
    if (!device || this.userDisconnect) return 'stopped';
    const stop = new AbortController();
    this.stopWaiting = () => stop.abort();
    try {
      if (!this.advertisementsUnavailable && typeof device.watchAdvertisements === 'function') {
        try {
          await new Promise<void>((resolve, reject) => {
            device.addEventListener('advertisementreceived', () => resolve(), { once: true, signal: stop.signal });
            stop.signal.addEventListener('abort', () => resolve(), { once: true });
            device.watchAdvertisements({ signal: stop.signal }).catch(reject);
          });
          return this.userDisconnect ? 'stopped' : 'seen';
        } catch (e) {
          if (this.userDisconnect) return 'stopped';
          this.advertisementsUnavailable = true;
          this.emit('log', `${this.name} : signal Bluetooth non surveillable (${errMsg(e)}), essai toutes les ${this.idlePollMs / 1000} s`);
        }
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, this.idlePolls++ < this.idleFastPolls ? this.idlePollMs : this.idleSlowPollMs);
        stop.signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
      });
      return this.userDisconnect ? 'stopped' : 'tick';
    } finally {
      this.stopWaiting = undefined;
      stop.abort(); // arrête la surveillance des annonces
    }
  }
}
