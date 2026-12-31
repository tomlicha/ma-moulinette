import type { PosterPlatform } from '../infra/share/poster-platform';

/** Remettre l'image d'une de mes sorties : la préparer, puis la partager, ou à défaut la télécharger. */

export type SendResult = 'shared' | 'saved' | 'cancelled' | 'failed' | 'busy';

/** Un toucher qui suit le précédent de moins que ça est le même geste : un double clic ne fait pas deux fichiers. */
const AGAIN_MS = 1000;

interface Image {
  key: string;
  file?: File;
  pending: Promise<File | undefined>;
}

export class PosterShare<D extends { fileName: string }> {
  private image: Image | undefined;
  private drawing = false;
  private lastMs = -Infinity;

  constructor(private readonly deps: { draw(data: D): Promise<Blob>; platform: PosterPlatform; now(): number }) {}

  /** Dessine d'avance : iPhone n'ouvre la feuille de partage que juste après un toucher. */
  prepare(data: D): void {
    this.drawn(data);
  }

  /**
   * Rien ne retient le bouton pendant que la feuille de partage est ouverte : elle peut ne jamais répondre, et le
   * navigateur refuse lui-même d'en ouvrir une seconde (`busy`).
   */
  async send(data: D): Promise<SendResult> {
    const now = this.deps.now();
    if (this.drawing || now - this.lastMs < AGAIN_MS) return 'busy';
    this.lastMs = now;
    const image = this.drawn(data);
    let { file } = image;
    // Prête, aucune attente avant `share`.
    if (!file) {
      this.drawing = true;
      try {
        file = await image.pending;
      } finally {
        this.drawing = false;
      }
    }
    if (!file) return 'failed';
    const { platform } = this.deps;
    if (platform.canShare(file)) {
      const said = await platform.share(file);
      if (said !== 'refused') return said;
    }
    return platform.save(file) ? 'saved' : 'failed';
  }

  private drawn(data: D): Image {
    const key = JSON.stringify(data);
    if (this.image?.key === key) return this.image;
    const image = { key } as Image;
    this.image = image;
    image.pending = this.deps.draw(data).then(
      (blob) => (image.file = new File([blob], data.fileName, { type: 'image/png' })),
      () => {
        if (this.image === image) this.image = undefined;
        return undefined;
      },
    );
    return image;
  }
}
