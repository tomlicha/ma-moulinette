import { PLACES, type Place, type PlaceMix, type PlaceVoice } from '../../domain/sound/places';
import { seamless } from './seamless';

/**
 * Niveau de chaque lieu à son plein, réglé à la mesure (tools/audio/preview.cjs). Le vent dans les arbres et la rumeur de la
 * ville sont des souffles continus : bien plus bas que les oiseaux, sinon le vent prend toute la place (Tom, 26 décembre 2026).
 */
const LEVELS: Record<Place, number> = { birds: 0.9, woods: 0.13, city: 0.2, water: 0.95 };
/** Un lieu s'installe et s'efface doucement (constante de temps, en s). */
const GLIDE_S = 1.2;
/** Fondu qui ferme la boucle, et bouts laissés de côté (le MP3 y ajoute du silence), en s. */
const LOOP_FADE_S = 2;
const TRIM_S = 0.1;
/** Un lieu quitté depuis ce temps rend sa mémoire ; un enregistrement manqué se redemande après le même délai, en s. */
const KEEP_S = 60;

interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

interface Slot {
  playing?: Playing;
  loading: boolean;
  /** Dernière fois qu'on l'a entendu, et moment avant lequel ne pas le redemander après un échec. */
  heardAt: number;
  retryAt: number;
}

/**
 * Les voix des lieux, branchées sur `out`. Une seule responsabilité : charger, faire sonner et rendre les enregistrements
 * selon un `PlaceMix`. Un enregistrement qui manque (hors ligne) laisse le lieu muet, sans gêner le reste.
 */
export class PlaceVoices {
  private readonly slots = new Map<Place, Slot>(PLACES.map((p) => [p, { loading: false, heardAt: 0, retryAt: 0 }]));

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly fetchPlace: (place: Place) => Promise<ArrayBuffer>,
    private readonly log: (message: string) => void,
  ) {}

  /** Les lieux prêts à sonner. */
  get ready(): Place[] {
    return PLACES.filter((p) => this.slots.get(p)!.playing);
  }

  apply(mix: PlaceMix, at = this.ctx.currentTime): void {
    for (const place of PLACES) {
      const slot = this.slots.get(place)!;
      const voice = mix[place];
      if (voice.level > 0) {
        slot.heardAt = at;
        if (!slot.playing && !slot.loading && at >= slot.retryAt) void this.load(place, slot);
      } else if (slot.playing && at - slot.heardAt > KEEP_S) {
        this.drop(slot);
      }
      if (slot.playing) this.glide(slot.playing, place, voice, at);
    }
  }

  /** Charge `place` d'avance ; ne rejette jamais. */
  async load(place: Place, slot = this.slots.get(place)!): Promise<void> {
    slot.loading = true;
    try {
      slot.playing = this.start(await this.ctx.decodeAudioData(await this.fetchPlace(place)));
    } catch (e) {
      slot.retryAt = this.ctx.currentTime + KEEP_S;
      this.log(`lieu sans son : ${e instanceof Error ? e.message : e}`);
    } finally {
      slot.loading = false;
    }
  }

  private glide(p: Playing, place: Place, voice: PlaceVoice, at: number): void {
    p.gain.gain.setTargetAtTime(voice.level * LEVELS[place], at, GLIDE_S);
    if (voice.level > 0) p.pan.pan.setTargetAtTime(voice.pan, at, GLIDE_S); // il s'éteint là où il était
  }

  private start(recording: AudioBuffer): Playing {
    const { ctx } = this;
    const rate = recording.sampleRate;
    const channels = Array.from({ length: recording.numberOfChannels }, (_, i) => seamless(recording.getChannelData(i), LOOP_FADE_S * rate, Math.floor(TRIM_S * rate)));
    const loop = ctx.createBuffer(channels.length, channels[0]!.length, rate);
    channels.forEach((c, i) => loop.copyToChannel(c, i));
    const source = ctx.createBufferSource();
    source.buffer = loop;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    source.connect(gain).connect(pan).connect(this.out);
    source.start();
    return { source, gain, pan };
  }

  private drop(slot: Slot): void {
    slot.playing!.source.stop();
    slot.playing!.source.disconnect();
    slot.playing!.pan.disconnect();
    slot.playing = undefined;
  }
}
