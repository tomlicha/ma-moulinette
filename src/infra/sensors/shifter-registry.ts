import type { KeyValueStore } from '../../shared/util/key-value-store';
import { canRecallDevices } from './device-registry';

export interface KnownShifter {
  /** Identifiant Web Bluetooth, comme pour les autres appareils (device-registry.ts). */
  id: string;
  name: string;
}

const KEY = 'mamoulinette.shifters';
/** La v2 vient en deux manettes : on en retient deux, les dernières connectées. */
const MAX = 2;

/**
 * Les manettes de vitesses déjà connectées, pour les retrouver au lancement. À part de `DeviceRegistry`, qui ne retient
 * qu'un appareil par rôle et dont dépend le passage automatique à l'accueil.
 */
export class ShifterRegistry {
  constructor(private readonly store: KeyValueStore) {}

  list(): KnownShifter[] {
    try {
      const raw = JSON.parse(this.store.getItem(KEY) ?? '[]') as unknown;
      return Array.isArray(raw) ? raw.filter(isShifter).slice(-MAX) : [];
    } catch {
      return []; // contenu corrompu ou stockage bloqué : la manette sera redemandée
    }
  }

  remember(shifter: KnownShifter): void {
    this.write([...this.list().filter((s) => s.id !== shifter.id), { id: shifter.id, name: shifter.name }].slice(-MAX));
  }

  forget(): void {
    this.write([]);
  }

  private write(list: KnownShifter[]) {
    try {
      this.store.setItem(KEY, JSON.stringify(list));
    } catch {
      // non mémorisée, sans conséquence
    }
  }
}

function isShifter(x: unknown): x is KnownShifter {
  const s = x as KnownShifter;
  return !!s && typeof s.id === 'string' && typeof s.name === 'string';
}

/** Parmi les appareils déjà autorisés pour ce site, ceux de ces identifiants ; rien là où le navigateur ne sait pas les rendre. */
export async function recallShifters(ids: string[]): Promise<BluetoothDevice[]> {
  if (!ids.length || !canRecallDevices()) return [];
  return (await navigator.bluetooth.getDevices()).filter((d) => ids.includes(d.id));
}
