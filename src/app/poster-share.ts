import type { PosterPlatform } from '../infra/share/poster-platform';

/** Remettre l'image d'une de mes sorties : la préparer, puis la partager, ou à défaut la télécharger. */

export type SendResult = 'shared' | 'saved' | 'cancelled' | 'failed' | 'busy';

interface Image {
  key: string;
  file?: File;
  pending: Promise<File | undefined>;
}

export class PosterShare<D extends { fileName: string }> {
  private image: Image | undefined;
  private sending = false;

  constructor(private readonly deps: { draw(data: D): Promise<Blob>; platform: PosterPlatform }) {}

  /** Dessine d'avance : iPhone n'ouvre la feuille de partage que juste après un toucher. */
  prepare(data: D): void {
    this.drawn(data);
  }

  async send(data: D): Promise<SendResult> {
    if (this.sending) return 'busy';
    this.sending = true;
    try {
      const image = this.drawn(data);
      // Prête, aucune attente avant `share`.
      const file = image.file ?? (await image.pending);
      if (!file) return 'failed';
      const { platform } = this.deps;
      if (platform.canShare(file)) {
        const said = await platform.share(file);
        if (said !== 'refused') return said;
      }
      return platform.save(file) ? 'saved' : 'failed';
    } finally {
      this.sending = false;
    }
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
