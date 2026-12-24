import type { KeyValueStore } from '../shared/util/key-value-store';

export const DEFAULT_VOLUME = 0.6;

/**
 * Les réglages du son, gardés sur l'appareil : allumé ou non, volume de 0 à 1. Rien d'autre : ni l'écran, ni ce qui joue.
 * Un stockage bloqué ou une valeur illisible donnent les valeurs de départ (allumé, 60 %).
 */
export class SoundSettings {
  /** Clés de stockage : elles ne changent pas, les valeurs déjà gardées en dépendent. */
  static readonly KEYS = { on: 'mamoulinette.sound', volume: 'mamoulinette.soundVolume' } as const;

  private onFlag: boolean;
  private level: number;

  constructor(private readonly store: KeyValueStore) {
    this.onFlag = this.read(SoundSettings.KEYS.on) !== '0';
    const raw = this.read(SoundSettings.KEYS.volume);
    const v = raw === null || raw.trim() === '' ? Number.NaN : Number(raw);
    this.level = v >= 0 && v <= 1 ? v : DEFAULT_VOLUME;
  }

  get on(): boolean {
    return this.onFlag;
  }

  set on(on: boolean) {
    this.onFlag = on;
    this.write(SoundSettings.KEYS.on, on ? '1' : '0');
  }

  get volume(): number {
    return this.level;
  }

  set volume(v: number) {
    if (!Number.isFinite(v)) return;
    this.level = Math.min(1, Math.max(0, v));
    this.write(SoundSettings.KEYS.volume, String(this.level));
  }

  private read(key: string): string | null {
    try {
      return this.store.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      this.store.setItem(key, value);
    } catch {
      // stockage bloqué : le réglage vaut pour cette visite
    }
  }
}
