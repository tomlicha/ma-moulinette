/**
 * Fluidité de la vue 3D, telle que le récepteur la garde : un résumé par fenêtre de sortie (cinq minutes au plus, un seul
 * parcours), jamais d'image par image. Sert à savoir sur quels appareils et à quels endroits ça rame, ce qu'aucune erreur
 * ne signale. Envoyé même sans erreur, comme la fiche du trainer.
 */

/** Ce que la vue mesure toutes les 500 ms (`RenderStats` côté rendu, sans en dépendre : cette couche est plus basse). */
export interface PerfSample {
  backend: 'webgpu' | 'webgl2';
  fps: number;
  frameP50Ms: number;
  frameP95Ms: number;
  frameMaxMs: number;
  triangles: number;
  drawCalls: number;
  /** Densité de pixels de l'image, en pixels par pixel CSS. */
  pixelRatio: number;
  /** Où en est le cycliste sur le parcours (m). */
  distanceM: number;
  course: string;
  quality: 'high' | 'low';
  /** Décor de Noël actif : il ajoute des objets à dessiner. */
  christmas: boolean;
  shadows: boolean;
  /** La vue est à la cadence régulière de 30 images par seconde. */
  halved?: boolean;
  /** Le GPU de la vue (fabricant, architecture, modèle quand le navigateur le donne). */
  gpu?: string;
}

/** Ce qui ne change pas d'une fenêtre à l'autre : un changement ferme la fenêtre. */
export interface PerfContext {
  course: string;
  quality: 'high' | 'low';
  christmas: boolean;
}

export interface PerfDevice {
  cores?: number;
  /** Mémoire arrondie par le navigateur (Go) : `navigator.deviceMemory`, absent hors Chromium. */
  memoryGb?: number;
  /** Densité de pixels de l'écran. */
  dpr: number;
  width: number;
  height: number;
}

export interface PerfSummary extends PerfContext {
  backend: 'webgpu' | 'webgl2';
  /** Le GPU de la vue : dit si un portable à deux GPU dessine sur l'intégré, ce que ni la fluidité ni le navigateur ne montrent. */
  gpu?: string;
  /** Les ombres ont été retirées pendant la fenêtre (appareil à la peine). */
  noShadows?: true;
  /** Part des échantillons à la cadence régulière de 30 (0 à 1) ; absente si la vue est restée à 60. */
  halvedShare?: number;
  /** Durée couverte par les échantillons (s). */
  seconds: number;
  samples: number;
  /** Médiane des médianes, des 95e centiles, et le pire 95e centile : la fluidité courante et ses pires moments. */
  frameP50Ms: number;
  frameP95Ms: number;
  frameP95WorstMs: number;
  /** La plus longue image vue (ms) : un gel. */
  frameMaxMs: number;
  /** Part des échantillons sous 25 images par seconde (0 à 1). */
  slowShare: number;
  drawCalls: number;
  triangles: number;
  resolution: { start: number; min: number; max: number; end: number; changes: number };
  /** Les pires endroits : position arrondie à 100 m et 95e centile. Trois au plus. */
  slowSpots: { m: number; p95: number }[];
}

export interface PerfReport {
  /** Identifiant d'installation (voir `install-id.ts`) : ni compte, ni nom. */
  install: string;
  userAgent?: string;
  device: PerfDevice;
  perf: PerfSummary;
}

export interface StoredPerf extends PerfReport {
  receivedAt: number;
}

export const PERF_LIMITS = { bodyBytes: 8 * 1024, string: 40, userAgent: 400, spots: 3, gpu: 120 };

/** Une fenêtre se clôt au bout de ce temps, ou quand le parcours change. */
export const PERF_WINDOW_MS = 5 * 60_000;
/** Échantillons ignorés au début d'une fenêtre : compilation des shaders, caches froids (10 s). */
const WARMUP_SAMPLES = 20;
/** Sous ce nombre d'échantillons (15 s), la fenêtre ne dit rien : on ne l'envoie pas. */
const MIN_SAMPLES = 30;
const SLOW_FPS = 25;
/** Un trou plus long entre deux échantillons (écran masqué, onglet en arrière-plan) ferme la fenêtre. */
const GAP_MS = 5000;

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Agrège les échantillons d'une fenêtre. Pur : l'horloge est donnée à chaque échantillon. `add` renvoie le résumé de la
 * fenêtre qui vient de se clore (parcours changé, fenêtre pleine, trou), `flush` celui de la fenêtre en cours.
 */
export class PerfCollector {
  private ctx: PerfContext | undefined;
  private samples: PerfSample[] = [];
  private warmup = WARMUP_SAMPLES;
  private startedAt = 0;
  private lastAt = 0;

  add(sample: PerfSample, nowMs: number): PerfSummary | undefined {
    const ctx: PerfContext = { course: sample.course, quality: sample.quality, christmas: sample.christmas };
    let closed: PerfSummary | undefined;
    const changed = this.ctx && (this.ctx.course !== ctx.course || this.ctx.quality !== ctx.quality || this.ctx.christmas !== ctx.christmas);
    const gap = this.samples.length > 0 && nowMs - this.lastAt > GAP_MS;
    const full = this.samples.length > 0 && nowMs - this.startedAt >= PERF_WINDOW_MS;
    if (changed || gap || full) {
      closed = this.flush();
      this.warmup = WARMUP_SAMPLES;
    }
    if (!this.ctx) this.warmup = WARMUP_SAMPLES;
    this.ctx = ctx;
    this.lastAt = nowMs;
    if (this.warmup > 0) {
      this.warmup--;
      return closed;
    }
    if (this.samples.length === 0) this.startedAt = nowMs;
    this.samples.push(sample);
    return closed;
  }

  /** Le résumé de la fenêtre en cours, qui repart de zéro. `undefined` si elle est trop courte pour dire quelque chose. */
  flush(): PerfSummary | undefined {
    const s = this.samples;
    const ctx = this.ctx;
    this.samples = [];
    this.warmup = WARMUP_SAMPLES;
    if (!ctx || s.length < MIN_SAMPLES) return undefined;
    const p95 = s.map((x) => x.frameP95Ms);
    const ratios = s.map((x) => x.pixelRatio);
    const spots = [...s]
      .sort((a, b) => b.frameP95Ms - a.frameP95Ms)
      .reduce<{ m: number; p95: number }[]>((out, x) => {
        const m = Math.round(x.distanceM / 100) * 100;
        if (out.length < PERF_LIMITS.spots && !out.some((o) => o.m === m)) out.push({ m, p95: r1(x.frameP95Ms) });
        return out;
      }, []);
    return {
      ...ctx,
      backend: s[0]!.backend,
      ...(s[0]!.gpu ? { gpu: s[0]!.gpu } : {}),
      ...(s.some((x) => !x.shadows) ? { noShadows: true as const } : {}),
      ...(s.some((x) => x.halved) ? { halvedShare: Math.round((s.filter((x) => x.halved).length / s.length) * 100) / 100 } : {}),
      seconds: Math.round((this.lastAt - this.startedAt) / 1000),
      samples: s.length,
      frameP50Ms: r1(median(s.map((x) => x.frameP50Ms))),
      frameP95Ms: r1(median(p95)),
      frameP95WorstMs: r1(Math.max(...p95)),
      frameMaxMs: Math.round(Math.max(...s.map((x) => x.frameMaxMs))),
      slowShare: Math.round((s.filter((x) => x.fps < SLOW_FPS).length / s.length) * 100) / 100,
      drawCalls: Math.round(median(s.map((x) => x.drawCalls))),
      triangles: Math.round(median(s.map((x) => x.triangles)) / 1000) * 1000,
      resolution: {
        start: ratios[0]!,
        min: Math.min(...ratios),
        max: Math.max(...ratios),
        end: ratios[ratios.length - 1]!,
        changes: ratios.filter((r, i) => i > 0 && r !== ratios[i - 1]).length,
      },
      slowSpots: spots,
    };
  }
}

const num = (v: unknown, max: number): number | undefined => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);

/** Valide un corps JSON inconnu ; `undefined` s'il ne ressemble pas à un rapport de fluidité. */
export function parsePerfReport(raw: unknown): PerfReport | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.install !== 'string' || !r.install || r.install.length > PERF_LIMITS.string * 2) return undefined;
  const d = r.device as Record<string, unknown> | undefined;
  const p = r.perf as Record<string, unknown> | undefined;
  if (!d || typeof d !== 'object' || !p || typeof p !== 'object') return undefined;

  const dpr = num(d.dpr, 16);
  const width = num(d.width, 20000);
  const height = num(d.height, 20000);
  if (dpr === undefined || width === undefined || height === undefined) return undefined;
  const device: PerfDevice = { dpr, width, height };
  const cores = num(d.cores, 1024);
  if (cores !== undefined) device.cores = cores;
  const memoryGb = num(d.memoryGb, 4096);
  if (memoryGb !== undefined) device.memoryGb = memoryGb;

  const str = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= PERF_LIMITS.string ? v : undefined);
  const gpu = typeof p.gpu === 'string' && p.gpu.length > 0 ? p.gpu.slice(0, PERF_LIMITS.gpu) : undefined;
  const halvedShare = num(p.halvedShare, 1);
  const course = str(p.course);
  if (!course) return undefined;
  if (p.backend !== 'webgpu' && p.backend !== 'webgl2') return undefined;
  if (p.quality !== 'high' && p.quality !== 'low') return undefined;
  if (typeof p.christmas !== 'boolean') return undefined;
  const fields = ['seconds', 'samples', 'frameP50Ms', 'frameP95Ms', 'frameP95WorstMs', 'frameMaxMs', 'slowShare', 'drawCalls', 'triangles'] as const;
  const nums: Record<string, number> = {};
  for (const k of fields) {
    const v = num(p[k], 1e9);
    if (v === undefined) return undefined;
    nums[k] = v;
  }
  const res = p.resolution as Record<string, unknown> | undefined;
  if (!res || typeof res !== 'object') return undefined;
  const resolution = { start: num(res.start, 16), min: num(res.min, 16), max: num(res.max, 16), end: num(res.end, 16), changes: num(res.changes, 1e6) };
  if (Object.values(resolution).some((v) => v === undefined)) return undefined;
  if (!Array.isArray(p.slowSpots) || p.slowSpots.length > PERF_LIMITS.spots) return undefined;
  const slowSpots: { m: number; p95: number }[] = [];
  for (const s of p.slowSpots as Record<string, unknown>[]) {
    const m = num(s?.m, 1e7);
    const v = num(s?.p95, 1e6);
    if (m === undefined || v === undefined) return undefined;
    slowSpots.push({ m, p95: v });
  }

  const ua = typeof r.userAgent === 'string' ? r.userAgent.slice(0, PERF_LIMITS.userAgent) : undefined;
  return {
    install: r.install,
    ...(ua ? { userAgent: ua } : {}),
    device,
    perf: { course, backend: p.backend, ...(gpu ? { gpu } : {}), ...(p.noShadows === true ? { noShadows: true as const } : {}), ...(halvedShare !== undefined ? { halvedShare } : {}), quality: p.quality, christmas: p.christmas, ...(nums as Record<(typeof fields)[number], number>), resolution: resolution as PerfSummary['resolution'], slowSpots },
  };
}
