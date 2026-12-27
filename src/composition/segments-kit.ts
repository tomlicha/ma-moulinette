import { SegmentSession } from '../app/segment-session';
import { segmentEligible } from '../domain/segments/eligibility';
import { profileMarks, segmentMapOverlay } from '../ui/ride/segment-marks';
import { SegmentScreen } from '../ui/ride/segment-model';
import type { SegmentView } from '../ui/ride/segment-view';
import { byId as $ } from '../ui/shared/dom';
import type { CancelReason } from '../domain/segments/timer';
import type { Wiring } from './wiring';

/** Les segments de la sortie : le chrono et ce qu'on en voit (chargé à part par composition/ride.ts). */
export function createSegmentsKit(w: Wiring): void {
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

  let nowMs = 0;
  session.on('events', (events) => screen.events(events, nowMs));
  session.on('progress', (progress) => {
    screen.progress = progress;
    w.ridePanel.map.overlay = progress && segmentMapOverlay(w.journey, progress.placed);
  });

  const cancel = (reason: CancelReason) => {
    session.cancel(reason);
    screen.clear();
    view?.show(undefined);
  };
  w.rideSession.on('started', () => cancel('stopped'));
  w.rideSession.on('tick', (frame) => {
    nowMs = frame.snapshot.elapsedS * 1000;
    session.tick(frame);
    view?.show(screen.banner(nowMs));
    view?.mark(profileMarks(w.journey.roadAt(frame.snapshot.distanceM), screen.progress?.placed));
  });
  w.rideSession.on('paused', () => cancel('paused'));
  w.rideSession.on('relocated', () => cancel('relocated'));
  w.rideSession.on('stopped', () => cancel('stopped'));
  w.segmentTiming = () => session.timing;
}
