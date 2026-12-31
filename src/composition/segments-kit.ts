import { SegmentJersey } from '../app/segment-jersey';
import { SegmentRecords } from '../app/segment-records';
import { SegmentSession } from '../app/segment-session';
import { segmentEligible } from '../domain/segments/eligibility';
import { fetchBoards, sendEfforts } from '../infra/net/segments';
import { SegmentOutbox } from '../infra/storage/segment-outbox';
import { profileMarks, segmentMapOverlay } from '../ui/ride/segment-marks';
import { SegmentScreen } from '../ui/ride/segment-model';
import type { SegmentView } from '../ui/ride/segment-view';
import '../ui/segments/hall-chip.css';
import { byId as $ } from '../ui/shared/dom';
import type { CancelReason } from '../domain/segments/timer';
import type { Wiring } from './wiring';

/** Ce que les segments demandent au carnet (composition/ride-log-kit.ts). */
export interface SegmentRide {
  id: () => string | undefined;
  massKg: () => number;
  /** Faux avec un trainer simulé. */
  counts: () => boolean;
  /** Un segment mené au bout : son temps va au carnet, compte ou non pour les classements. */
  done: (segmentId: string, ms: number) => void;
}

/** Les segments de la sortie : le chrono, les records et ce qu'on en voit (chargé à part par composition/ride-log-kit.ts). */
export function createSegmentsKit(w: Wiring, ride: SegmentRide): void {
  const session = new SegmentSession({
    journey: w.journey,
    eligible: () =>
      segmentEligible({
        paced: w.rideSession.paced,
        groupRunning: w.group.running,
        following: w.follow.state !== undefined,
        freeWheel: w.workoutSession.state?.step.kind === 'free',
      }),
  });
  const screen = new SegmentScreen();
  let view: SegmentView | undefined;
  // Demandé d'ici : le bandeau et sa feuille de style ne pèsent pas sur le lancement.
  void import('../ui/ride/segment-view').then((m) => (view = new m.SegmentView($('hud'), $('near')))).catch(() => {});

  const jersey = new SegmentJersey(() => w.segmentJerseyChanged?.());
  w.segmentJersey = () => jersey.current;
  const records = new SegmentRecords({
    userId: () => w.accountUserId,
    counts: ride.counts,
    massKg: ride.massKg,
    rideId: ride.id,
    fetch: fetchBoards,
    send: sendEfforts,
    outbox: new SegmentOutbox(w.prefs),
    board: (me, board) => {
      jersey.board(me, board);
      screen.board(me, board);
    },
    ranked: (segmentId, day, all) => screen.ranked(segmentId, day, all),
    uploaded: () => w.recordsChanged?.(),
  });
  const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)');
  addEventListener('online', () => void records.flush());

  let nowMs = 0;
  session.on('events', (events) => {
    screen.events(events, nowMs);
    records.events(events);
    for (const e of events) if (e.type === 'finish') ride.done(e.effort.segmentId, e.effort.durationMs);
  });
  session.on('progress', (progress) => {
    screen.progress = progress;
    jersey.progress(progress);
    w.ridePanel.map.overlay = progress && segmentMapOverlay(w.journey, progress.placed);
  });

  const cancel = (reason: CancelReason) => {
    session.cancel(reason);
    screen.clear();
    view?.show(undefined);
  };
  w.rideSession.on('started', () => {
    cancel('stopped');
    void records.flush(); // ce qui n'a pas pu partir la dernière fois
  });
  w.rideSession.on('tick', (frame) => {
    nowMs = frame.snapshot.elapsedS * 1000;
    session.tick(frame);
    screen.size = phone.matches ? 3 : 5;
    view?.show(screen.banner(nowMs));
    view?.mark(profileMarks(w.journey.roadAt(frame.snapshot.distanceM), screen.progress?.placed));
  });
  w.rideSession.on('paused', () => cancel('paused'));
  w.rideSession.on('relocated', () => cancel('relocated'));
  w.rideSession.on('stopped', () => cancel('stopped'));
  w.segmentTiming = () => session.timing;
  hallOfFame(w);
}

/** Le Hall of fame, ouvert depuis l'accueil : la fenêtre et ses classements, chargés à la première ouverture. */
function hallOfFame(w: Wiring): void {
  const chip = $<HTMLButtonElement>('open-hall');
  let loading: Promise<() => void> | undefined;
  const load = async () => {
    const [{ HallOfFame }, { HallScreen }] = await Promise.all([import('../app/hall-of-fame'), import('../ui/segments/hall-screen')]);
    const screen = new HallScreen($<HTMLDialogElement>('hall'), { select: (id) => hall.select(id), retry: () => hall.retry(), close: () => hall.close() });
    const hall = new HallOfFame({ userId: () => w.accountUserId, fetch: () => fetchBoards(), show: (state) => screen.show(state) });
    // Un autre écran (le départ au pédalage compris) ferme la fenêtre.
    addEventListener('hashchange', () => screen.close());
    return () => {
      screen.open();
      hall.open();
    };
  };
  chip.addEventListener('click', () => {
    loading ??= load();
    void loading.then(
      (open) => open(),
      () => (loading = undefined),
    );
  });
  chip.hidden = false;
}
