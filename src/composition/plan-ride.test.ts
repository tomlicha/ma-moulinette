import { describe, expect, it, vi } from 'vitest';
import type { PlanDraft } from '../app/wall-plan';
import type { InviteFlow } from '../app/invite-flow';
import type { Workout } from '../domain/workout/model';
import type { NewEventFields } from '../infra/net/events';
import type { GroupEvent } from '../infra/net/events-protocol';
import { planRide } from './plan-ride';

const NOW = new Date(2027, 0, 9, 12).getTime();
const WORKOUT: Workout = { name: 'x'.repeat(100), description: 'd'.repeat(500), steps: [], messages: [], warnings: [] };
const DRAFT: PlanDraft = { date: '2027-01-10', time: '18:30', workoutValue: 'lib:1', courseId: 'col', visibility: 'friends' };

function setup(answer: Awaited<ReturnType<InviteFlow['create']>> = { ok: true, invited: { ok: true } }) {
  const book = { events: [] as GroupEvent[] };
  const create = vi.fn(async (_f: NewEventFields) => {
    if (answer.ok) book.events = [{ id: 'neuf', mine: true } as GroupEvent];
    return answer;
  });
  const deps = { invites: { create }, book, workout: (v: string) => (v === 'lib:1' ? WORKOUT : undefined), rider: () => ({ ftpW: 250, massKg: 72 }), now: () => NOW };
  return { create, deps };
}

describe('programmer une sortie', () => {
  it('envoie la sortie, coupée aux bornes du serveur, à l’allure du créateur, et rend la nouvelle', async () => {
    const { create, deps } = setup();
    expect(await planRide(deps, DRAFT)).toEqual({ ok: true, id: 'neuf' });
    const sent = create.mock.calls[0]![0];
    expect(sent).toMatchObject({ courseId: 'col', visibility: 'friends', ftpW: 250, massKg: 72, startAt: new Date(2027, 0, 10, 18, 30).getTime() });
    expect([sent.workout.name.length, sent.workout.description!.length]).toEqual([80, 400]);
  });

  it('« Dans 10 min » : l’heure se compte à l’envoi, quoi que dise la case cachée', async () => {
    const { create, deps } = setup();
    expect(await planRide(deps, { ...DRAFT, date: 'in:10', time: '' })).toMatchObject({ ok: true });
    expect(create.mock.calls[0]![0].startAt).toBe(deps.now() + 10 * 60_000);
  });

  it('« Dans 5 min » envoyé pile à la minute passe, même si l’horloge avance pendant l’envoi', async () => {
    const { deps } = setup();
    let now = deps.now();
    expect(await planRide({ ...deps, now: () => now++ }, { ...DRAFT, date: 'in:5' })).toMatchObject({ ok: true });
  });

  it('un départ trop proche ou trop loin ne part pas, et on dit pourquoi', async () => {
    const { create, deps } = setup();
    expect(await planRide(deps, { ...DRAFT, date: '2027-01-09', time: '12:04' })).toEqual({ ok: false, error: 'Choisis une heure au moins 5 minutes à l’avance.' });
    expect(await planRide(deps, { ...DRAFT, date: '2027-04-09' })).toEqual({ ok: false, error: 'Pas plus de 60 jours à l’avance.' });
    expect(await planRide(deps, { ...DRAFT, time: '' })).toEqual({ ok: false, error: 'Choisis une date et une heure.' });
    expect(create).not.toHaveBeenCalled();
  });

  it('une balade libre passe ; une séance disparue non', async () => {
    const { create, deps } = setup();
    expect(await planRide(deps, { ...DRAFT, workoutValue: 'lib:parti' })).toEqual({ ok: false, error: 'Choisis une séance.' });
    await planRide(deps, { ...DRAFT, workoutValue: 'balade:3600' });
    expect(create.mock.calls[0]![0].workout.freeRide).toBe(true);
  });

  it('refusée par le serveur : ses mots ; l’invitation seule refusée : la sortie est prise', async () => {
    expect(await planRide(setup({ ok: false, reason: 'too_many' }).deps, DRAFT)).toMatchObject({ ok: false, error: expect.stringContaining('rendez-vous à venir') });
    expect(await planRide(setup({ ok: true, invited: { ok: false, reason: 'not_friend' } }).deps, DRAFT)).toEqual({ ok: true, id: 'neuf', missed: 'not_friend' });
  });
});
