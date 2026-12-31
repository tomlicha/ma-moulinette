import { describe, expect, it, vi } from 'vitest';
import { WallPlan, type PlanDraft } from './wall-plan';

const DRAFT: PlanDraft = { date: '2027-01-10', time: '18:30', workoutValue: 'lib:1', courseId: 'col', visibility: 'all' };

function setup() {
  let answer!: (error: string | undefined) => void;
  const submit = vi.fn((_d: PlanDraft) => new Promise<string | undefined>((r) => (answer = r)));
  const plan = new WallPlan(submit);
  const changed = vi.fn();
  plan.onChange(changed);
  return { plan, submit, changed, answer: (e?: string) => answer(e) };
}

describe('« Proposer une sortie » au mur', () => {
  it('garde les choix au fil des touchers', () => {
    const { plan, changed } = setup();
    expect(plan.state.draft).toBeUndefined();
    plan.open(DRAFT);
    plan.set({ courseId: 'plat' });
    expect(plan.state.draft).toEqual({ ...DRAFT, courseId: 'plat' });
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('un refus se dit et garde les choix ; un nouveau choix l’efface', async () => {
    const { plan, answer } = setup();
    plan.open(DRAFT);
    const sent = plan.send();
    expect(plan.state.sending).toBe(true);
    answer('Trop tôt.');
    expect(await sent).toBe(false);
    expect(plan.state).toMatchObject({ draft: DRAFT, error: 'Trop tôt.', sending: false });
    plan.set({ time: '19:00' });
    expect(plan.state.error).toBeUndefined();
  });

  it('prise : le formulaire se referme', async () => {
    const { plan, answer } = setup();
    plan.open(DRAFT);
    const sent = plan.send();
    answer();
    expect(await sent).toBe(true);
    expect(plan.state.draft).toBeUndefined();
  });

  it('deux touchers sur « Afficher » : un seul envoi', () => {
    const { plan, submit } = setup();
    plan.open(DRAFT);
    void plan.send();
    void plan.send();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('fermé pendant l’envoi : la réponse ne rouvre rien', async () => {
    const { plan, answer } = setup();
    plan.open(DRAFT);
    const sent = plan.send();
    plan.close();
    answer('Trop tôt.');
    expect(await sent).toBe(false);
    expect(plan.state).toEqual({ sending: false });
  });

  it('rien à envoyer quand il est fermé', async () => {
    const { plan, submit } = setup();
    expect(await plan.send()).toBe(false);
    expect(submit).not.toHaveBeenCalled();
  });
});
