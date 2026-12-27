import { describe, expect, it } from 'vitest';
import { WORLDS } from '../course/courses/worlds';
import { Journey } from '../sim/journey';
import { placeSegments } from './placement';

const summary = (j: Journey, fromM: number, horizonM: number) =>
  placeSegments(j.legsAhead(fromM, horizonM)).map((p) => [p.segment.id, Math.round(p.startM), Math.round(p.endM)]);

describe('la place des segments sur le trajet', () => {
  it('place le sprint de la Vallée puis le Col sur le parcours du Col', () => {
    expect(summary(new Journey(WORLDS, 'col'), 0, 9000).slice(0, 2)).toEqual([
      ['sprint-vallee', 1620, 1920],
      ['col', 2578, 8768],
    ]);
  });

  it('place les tours du vélodrome bout à bout', () => {
    const laps = summary(new Journey(WORLDS, 'velodrome'), 0, 1100).filter(([id]) => id === 'tour-velodrome');
    expect(laps.map(([, start]) => start)).toEqual([0, 503]);
  });

  it('ne place pas un tour dont il manque la seconde moitié', () => {
    const [first] = new Journey(WORLDS, 'velodrome').legsAhead(0, 10);
    expect(placeSegments([first!])).toEqual([]);
  });

  it('suit la route choisie au carrefour : en quittant le parcours, le segment d’après n’est plus là', () => {
    const j = new Journey(WORLDS, 'col');
    expect(summary(j, 0, 9000).map(([id]) => id)).toContain('col');
    const junction = j.pendingJunction(j.committedEndM - 200)!;
    const other = junction.options.findIndex((o) => !o.onCourse && o.edgeId !== 'col' && !o.cableS);
    expect(j.choose(other)).toBe(true);
    expect(summary(j, 0, 9000).map(([id]) => id)).not.toContain('col');
  });

  it('garde le segment sous le cycliste même quand son départ est derrière lui', () => {
    const j = new Journey(WORLDS, 'col');
    j.update(3000);
    expect(summary(j, 3000, 500)).toContainEqual(['col', 2578, 8768]);
  });
});
