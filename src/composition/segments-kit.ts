import { SegmentRecords } from '../app/segment-records';
import { SegmentSession } from '../app/segment-session';
import { segmentEligible } from '../domain/segments/eligibility';
import { fetchBoards, sendEfforts } from '../infra/net/segments';
import { SegmentOutbox } from '../infra/storage/segment-outbox';
import { profileMarks, segmentMapOverlay } from '../ui/ride/segment-marks';
import { SegmentScreen } from '../ui/ride/segment-model';
import type { SegmentView } from '../ui/ride/segment-view';
import { byId as $ } from '../ui/shared/dom';
import type { CancelReason } from '../domain/segments/timer';
import type { Wiring } from './wiring';

/** Ce que les segments demandent au carnet (composition/ride-log-kit.ts). */
export interface SegmentRide {
  id: () => string | undefined;
  massKg: () => number;
  /** Faux avec un trainer simulé. */
  counts: () => boolean;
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

  const records = new SegmentRecords({
    userId: () => w.accountUserId,
    counts: ride.counts,
    massKg: ride.massKg,
    rideId: ride.id,
    fetch: fetchBoards,
    send: sendEfforts,
    outbox: new SegmentOutbox(w.prefs),
    board: (me, board) => screen.board(me, board),
    ranked: (segmentId, day, all) => screen.ranked(segmentId, day, all),
    uploaded: () => w.recordsChanged?.(),
  });
  const phone = matchMedia('(pointer: coarse) and (orientation: landscape) and (max-height: 600px)');
  addEventListener('online', () => void records.flush());

  let nowMs = 0;
  session.on('events', (events) => {
    screen.events(events, nowMs);
    records.events(events);
  });
  session.on('progress', (progress) => {
    screen.progress = progress;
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
}
