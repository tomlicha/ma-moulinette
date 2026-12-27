import { SegmentSession } from '../app/segment-session';
import { segmentEligible } from '../domain/segments/eligibility';
import type { Wiring } from './wiring';

/** Le chrono des segments, branché sur la sortie (chargé à part par composition/ride.ts). */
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
  w.rideSession.on('started', () => session.cancel('stopped'));
  w.rideSession.on('tick', (frame) => session.tick(frame));
  w.rideSession.on('paused', () => session.cancel('paused'));
  w.rideSession.on('relocated', () => session.cancel('relocated'));
  w.rideSession.on('stopped', () => session.cancel('stopped'));
  w.segmentTiming = () => session.timing;
}
