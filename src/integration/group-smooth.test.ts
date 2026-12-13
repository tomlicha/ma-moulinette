/**
 * Deux appareils en séance de groupe, la salle au milieu (envois toutes les 250 ms, gigue du réseau et des minuteurs) : le
 * second voit le premier avancer sans à-coups, par rapport à lui-même. Les pas de la simulation de groupe durent 100 ms :
 * une position arrêtée au dernier pas joué faisait sauter l'autre coureur de 75 cm d'un message à l'autre.
 */
import { describe, expect, it } from 'vitest';
import { GroupPace } from '../domain/group/group-pace';
import { Ride } from '../domain/sim/ride';
import type { Workout } from '../domain/workout/model';
import { Interpolator, type Sample } from '../infra/net/interpolation';

const flat = { lengthM: 100_000, gradeAt: () => 0, altitudeAt: () => 0 } as never;
const workout: Workout = { name: 'Plat', steps: [{ kind: 'steady', durationS: 3600, target: { kind: 'ftp', from: 0.65, to: 0.65 } }], messages: [], warnings: [] };
const START_MS = 60_000;

let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function device(joinMs: number) {
  const clock = { now: joinMs };
  const pace = new GroupPace(workout, () => clock.now - START_MS);
  return { clock, pace, ride: new Ride(flat, pace.rider), nextTick: joinMs, shown: 0, state: { d: 0, v: 0 }, lastSent: -Infinity };
}

describe('séance de groupe vue des autres', () => {
  it('avance sans à-coups', () => {
    const a = device(START_MS);
    const b = device(START_MS + 37);
    const interp = new Interpolator();
    const toServer: { at: number; s: Sample }[] = [];
    const toB: { at: number; s: Sample }[] = [];
    let latest: Sample | undefined;
    let nextServer = START_MS + 100;
    const gap: number[] = [];

    for (let now = START_MS; now < START_MS + 60_000; now++) {
      for (const dev of [a, b]) {
        if (now < dev.nextTick) continue;
        dev.nextTick += 100 + Math.round(random() * 8 - 2);
        dev.clock.now = now;
        dev.pace.advance(dev.ride);
        const s = dev.ride.snapshot(dev.pace.aheadS());
        dev.state = { d: s.distanceM, v: s.speedKmh / 3.6 };
        if (dev === a && now - a.lastSent >= 250) {
          a.lastSent = now;
          toServer.push({ at: now + 30, s: { t: now, d: s.distanceM, speedMs: a.state.v, cadenceRpm: 85 } });
        }
      }
      while (toServer[0] && toServer[0].at <= now) latest = toServer.shift()!.s;
      if (now >= nextServer) {
        nextServer += 250;
        if (latest) toB.push({ at: now + 30 + Math.round(random() * 20), s: latest });
      }
      while (toB[0] && toB[0].at <= now) interp.push(now, toB.shift()!.s);
      if (now % 16 !== 0) continue;
      // Comme la vue 3D : B avance à sa vitesse et se recale en douceur sur sa simulation.
      b.shown += b.state.v * 0.016;
      b.shown += (b.state.d - b.shown) * 0.048;
      const seen = interp.at(now);
      if (seen && now > START_MS + 30_000) gap.push(seen.d - b.shown);
    }

    const worst = Math.max(...gap.slice(1).map((x, i) => Math.abs(x - gap[i]!)));
    expect(worst).toBeLessThan(0.1);
    expect(Math.max(...gap) - Math.min(...gap)).toBeLessThan(0.3);
  });
});
