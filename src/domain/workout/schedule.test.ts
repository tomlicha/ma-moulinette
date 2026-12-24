import { describe, expect, it } from 'vitest';
import type { SavedWorkout } from './library';
import { addDays, agenda, dayMark, firstToOpen, isArchived, listed, scheduleOf, type PlanProgress } from './schedule';
import { dayTile, longDay, monthTitle, shortDay } from './schedule-labels';

const TODAY = '2026-12-03';
const w = (id: string, scheduledAt?: string, progress?: PlanProgress): SavedWorkout => ({
  id, name: id, blocks: [], updatedAt: 0,
  ...(scheduledAt ? { source: { provider: 'intervals' as const, externalId: id, scheduledAt } } : {}),
  ...(progress ? { progress } : {}),
});

describe('agenda des séances planifiées', () => {
  it('classe une séance d’après sa date prévue', () => {
    const kind = (day: string) => scheduleOf(w('a', day), TODAY).kind;
    expect(kind('2026-12-03')).toBe('today');
    expect(kind('2026-12-09')).toBe('upcoming');
    expect(kind('2026-12-10')).toBe('later');
    expect(kind('2026-11-27')).toBe('late');
    expect(kind('2026-11-26')).toBe('missed');
    expect(scheduleOf(w('a'), TODAY).kind).toBe('undated');
    expect(scheduleOf(w('a', '2026-12-03T07:30:00'), TODAY).kind).toBe('today');
  });

  it('range une séance faite dans l’archive, quelle que soit sa date', () => {
    expect(isArchived(w('a', '2026-12-08', { doneOn: TODAY }), TODAY)).toBe(true);
  });

  it('« Remettre à faire » repart pour une semaine', () => {
    const restored = w('a', '2026-11-01', { restoredOn: TODAY });
    expect(scheduleOf(restored, TODAY).kind).toBe('late');
    expect(scheduleOf(restored, addDays(TODAY, 7)).kind).toBe('missed');
  });

  it('trie les listes et n’en montre pas les séances trop lointaines', () => {
    const a = agenda([w('mine'), w('b', '2026-12-08'), w('a', '2026-12-05'), w('far', '2026-12-20'), w('late', '2026-12-01'), w('now', TODAY),
      w('old', '2026-11-20'), w('done', '2026-11-30', { doneOn: '2026-12-01' })], TODAY);
    expect(listed(a).map((x) => x.id)).toEqual(['late', 'now', 'a', 'b', 'mine']);
    expect(a.archive.map((x) => [x.workout.id, x.kind, x.day])).toEqual([['done', 'done', '2026-12-01'], ['old', 'missed', '2026-11-20']]);
    expect(firstToOpen(a)?.id).toBe('now');
  });

  it('passe les mois et les années', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('dit les jours en français', () => {
    expect(dayTile(TODAY)).toEqual({ weekday: 'JEU', date: '3' });
    expect(longDay('2026-12-01')).toBe('mardi 1er décembre');
    expect(shortDay(TODAY)).toBe('jeu. 3 déc.');
    expect(monthTitle(TODAY)).toBe('Décembre 2026');
  });
});

describe('dayMark : la pastille de date d’une séance', () => {
  const mark = (day: string, progress?: PlanProgress) => dayMark(w('a', day, progress), TODAY);

  it('dit le jour prévu et son ton : du jour, à venir, en retard', () => {
    expect(mark('2026-12-03')).toEqual({ day: '2026-12-03', tone: 'today' });
    expect(mark('2026-12-06')).toEqual({ day: '2026-12-06', tone: 'next' });
    expect(mark('2026-12-01')).toEqual({ day: '2026-12-01', tone: 'late' });
  });

  it('une séance faite porte le jour où elle l’a été ; une manquée, le jour prévu', () => {
    expect(mark('2026-12-01', { doneOn: '2026-12-02' })).toEqual({ day: '2026-12-02', tone: 'done' });
    expect(mark('2026-11-01')).toEqual({ day: '2026-11-01', tone: 'missed' });
  });

  it('une séance sans date n’en a pas', () => {
    expect(dayMark(w('a'), TODAY)).toBeUndefined();
  });
});
