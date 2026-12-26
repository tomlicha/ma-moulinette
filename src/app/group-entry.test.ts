import { describe, expect, it, vi } from 'vitest';
import { baladeWorkout } from '../domain/group/balade';
import type { Workout } from '../domain/workout/model';
import { GroupEntry } from './group-entry';

const sweet = { name: 'Sweet spot', steps: [], messages: [], warnings: [] } as Workout;
const summary = (id: string, freeRide?: true) => ({ id, name: 'x', workoutName: 'x', courseId: 'col', t0: 0, durationS: 1800, count: 1, ...(freeRide && { freeRide }) });

function setup(canErg: boolean) {
  const groups = { online: { groups: [summary('s1'), summary('b1', true)] }, join: vi.fn(), create: vi.fn() };
  const notice = vi.fn();
  const entry = new GroupEntry({ canErg: () => canErg, notice, resolve: (v) => (v === 'lib:1' ? sweet : undefined), groups, ref: () => ({ ftpW: 250, massKg: 75 }) });
  return { entry, groups, notice };
}

describe('GroupEntry', () => {
  it('sans ERG : une balade se crée et se rejoint, pas une séance', () => {
    const { entry, groups, notice } = setup(false);
    entry.create(300, 'balade:3600', 'col');
    expect(groups.create).toHaveBeenCalledExactlyOnceWith(baladeWorkout(3600), 'col', 300, { ftpW: 250, massKg: 75 });
    entry.join('b1');
    expect(groups.join).toHaveBeenCalledExactlyOnceWith('b1');
    expect(notice).toHaveBeenLastCalledWith('');
    entry.create(300, 'lib:1', 'col');
    entry.join('s1');
    expect(groups.create).toHaveBeenCalledTimes(1);
    expect(groups.join).toHaveBeenCalledTimes(1);
    expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('ERG'));
  });

  it('une invitation à une balade se rejoint sans ERG, même avant que la liste la montre', () => {
    const { entry, groups } = setup(false);
    entry.invited({ id: 'b9', freeRide: true });
    entry.invited({ id: 's9' });
    entry.join('b9');
    entry.join('s9');
    expect(groups.join.mock.calls).toEqual([['b9']]);
  });

  it('avec ERG : la séance se crée ; une valeur inconnue ne crée rien', () => {
    const { entry, groups } = setup(true);
    entry.create(60, 'lib:1', 'col');
    entry.create(60, 'lib:404', 'col');
    entry.join('s1');
    expect(groups.create).toHaveBeenCalledExactlyOnceWith(sweet, 'col', 60, { ftpW: 250, massKg: 75 });
    expect(groups.join).toHaveBeenCalledWith('s1');
  });
});
