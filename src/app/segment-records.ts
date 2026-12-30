import type { SegmentBoard } from '../domain/segments/boards';
import type { SegmentEvent } from '../domain/segments/timer';
import type { EffortUpload } from '../domain/segments/upload';
import type { EffortsResponse, SegmentsResponse } from '../infra/net/segments';
import type { SegmentOutbox } from '../infra/storage/segment-outbox';

export interface SegmentRecordsDeps {
  /** Le compte connecté ; rien pour un visiteur. */
  userId: () => string | undefined;
  /** Faux avec un trainer simulé : le temps s'affiche, il ne compte pas. */
  counts: () => boolean;
  massKg: () => number;
  rideId: () => string | undefined;
  fetch: (ids: string[]) => Promise<SegmentsResponse | undefined>;
  send: (efforts: EffortUpload[]) => Promise<EffortsResponse | undefined>;
  outbox: SegmentOutbox;
  /** Un classement reçu, et son identifiant dedans. */
  board: (me: string, board: SegmentBoard) => void;
  /** Les rangs d'un temps envoyé ; `dayRank` 0 : pas de rang sur 24 h. */
  ranked: (segmentId: string, dayRank: number, allRank: number) => void;
  /** Le serveur a gardé un temps : les maillots ont pu changer. */
  uploaded: () => void;
  clock?: () => number;
}

/** Les records pendant la sortie : le classement chargé à l'approche, le temps envoyé à l'arrivée, ses rangs au retour. */
export class SegmentRecords {
  /** Le segment annoncé, son classement déjà demandé : pas redemandé à son départ. */
  private announced: string | undefined;

  constructor(private readonly deps: SegmentRecordsDeps) {}

  events(events: readonly SegmentEvent[]): void {
    /** Le tour qu'on vient de finir : son classement se recharge après l'envoi, pas la peine de le demander au départ. */
    let finished: string | undefined;
    for (const e of events) {
      if (e.type === 'announce') void this.load((this.announced = e.placed.segment.id));
      if (e.type === 'start' && this.announced !== e.placed.segment.id && finished !== e.placed.segment.id) void this.load(e.placed.segment.id);
      if (e.type === 'start' || e.type === 'cancelled') this.announced = undefined;
      if (e.type === 'finish') {
        finished = e.placed.segment.id;
        void this.finished(e);
      }
    }
  }

  /** Envoie les temps qui attendent (arrivée, départ d'une sortie, retour du réseau). */
  async flush(): Promise<EffortsResponse | undefined> {
    const userId = this.deps.userId();
    const out = userId ? await this.deps.outbox.flush(userId, this.deps.send) : undefined;
    if (out?.accepted.length) this.deps.uploaded();
    return out;
  }

  private async load(segmentId: string): Promise<void> {
    if (!this.deps.userId()) return;
    const res = await this.deps.fetch([segmentId]);
    const board = res?.boards[0];
    if (res && board) this.deps.board(res.me, board);
  }

  private async finished({ effort }: Extract<SegmentEvent, { type: 'finish' }>): Promise<void> {
    await this.upload(effort);
    await this.load(effort.segmentId); // le tour suivant et la prochaine annonce partent du classement à jour
  }

  private async upload(effort: Extract<SegmentEvent, { type: 'finish' }>['effort']): Promise<void> {
    const userId = this.deps.userId();
    if (!userId || !this.deps.counts()) return;
    const id = `${(this.deps.clock ?? Date.now)()}-${effort.segmentId}`;
    const rideId = this.deps.rideId();
    this.deps.outbox.add(userId, { id, ...(rideId && { rideId }), massKg: this.deps.massKg(), ...effort });
    const out = await this.flush();
    const mine = out?.accepted.find((a) => a.id === id);
    if (!mine) return;
    this.deps.ranked(effort.segmentId, mine.dayRank, mine.allRank);
  }
}
