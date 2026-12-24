import { describe, expect, it, vi } from 'vitest';
import type { GroupState } from '../infra/net/group-protocol';
import { warmUpCourseId, warmUpRecordedM } from './warm-up';

const group = { courseId: 'col' } as GroupState;

describe("l'échauffement en attendant un groupe", () => {
  it('en attente : le parcours du groupe, à la suite de ce qui est déjà enregistré', () => {
    const waiting = { pending: true, group };
    expect(warmUpCourseId(waiting, 'plat')).toBe('col');
    expect(warmUpRecordedM(waiting, () => 3200)).toBe(3200);
  });

  it.each([
    ['sans salle', undefined],
    ['hors groupe', { pending: false, group: undefined }],
    ['groupe parti', { pending: false, group }],
  ])('%s : le parcours choisi, et rien de repris', (_name, state) => {
    const recordedM = vi.fn(() => 3200);
    expect(warmUpCourseId(state, 'plat')).toBe('plat');
    expect(warmUpRecordedM(state, recordedM)).toBe(0);
    expect(recordedM).not.toHaveBeenCalled();
  });
});
