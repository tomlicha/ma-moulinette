import { describe, expect, it } from 'vitest';
import { lazyRecap } from './lazy-recap';
import type { RecapContent } from './recap';

type Recap = ReturnType<typeof import('./recap').setupRecap>;

/** Un récapitulatif qui note ce qu'on lui demande, chargé quand le test le décide. */
function setup() {
  const calls: string[] = [];
  let open = false;
  const view: Recap = {
    get open() {
      return open;
    },
    show: (c) => void (calls.push(`show ${c.title}`), (open = true)),
    showProgress: (startMs) => void calls.push(`progress ${startMs}`),
    showPlanReturn: (s) => void calls.push(`plan ${s.kind}`),
    showArchive: (s) => void calls.push(`archive ${s.kind}`),
    close: () => void (calls.push('close'), (open = false)),
    withdraw: () => void (calls.push('withdraw'), (open = false)),
    dismissByPedaling: () => void (calls.push('pedaling'), (open = false)),
  };
  let loads = 0;
  let fail = false;
  let deliver: () => void = () => {};
  let idle: () => void = () => {};
  const failures: unknown[] = [];
  const recap = lazyRecap(
    () => {
      loads++;
      return new Promise<Recap>((resolve, reject) => (deliver = () => (fail ? reject(new Error('réseau')) : resolve(view))));
    },
    (error) => void failures.push(error),
    (run) => (idle = run),
  );
  const arrive = async (failing = false) => {
    fail = failing;
    deliver();
    await new Promise((r) => setTimeout(r));
  };
  return { recap, calls, failures, arrive, idle: () => idle(), loads: () => loads };
}

const content = { title: 'Col' } as RecapContent;

describe('le récapitulatif chargé à la demande', () => {
  it('ne charge rien au lancement, puis une seule fois dès que le navigateur est au repos', async () => {
    const t = setup();
    t.recap.close(); // le routeur ferme le récapitulatif hors de la Sortie, dès le lancement
    t.recap.withdraw();
    t.recap.dismissByPedaling();
    expect(t.loads()).toBe(0);
    t.idle();
    await t.arrive();
    t.recap.show(content);
    expect(t.loads()).toBe(1);
    expect(t.calls).toEqual(['show Col']);
  });

  it('demandé avant d’être arrivé, il s’ouvre dès son arrivée, les demandes dans leur ordre', async () => {
    const t = setup();
    t.recap.showPlanReturn({ kind: 'none' });
    t.recap.show(content);
    t.recap.showArchive({ kind: 'none' });
    t.recap.showProgress(12, () => {});
    expect(t.recap.open).toBe(true); // attendu : le pédalage doit pouvoir l'écarter
    expect(t.calls).toEqual([]);
    await t.arrive();
    expect(t.calls).toEqual(['plan none', 'show Col', 'archive none', 'progress 12']);
    expect(t.recap.open).toBe(true);
  });

  it.each(['close', 'withdraw', 'dismissByPedaling'] as const)('refermé (%s) avant d’être arrivé, il suit la même règle qu’ouvert', async (how) => {
    const t = setup();
    t.recap.show(content);
    t.recap[how]();
    expect(t.recap.open).toBe(false);
    await t.arrive();
    expect(t.calls).toEqual(['show Col', how === 'dismissByPedaling' ? 'pedaling' : how]);
    expect(t.recap.open).toBe(false);
  });

  it('un chargement raté au repos est signalé, puis retenté à la demande suivante', async () => {
    const t = setup();
    t.idle();
    await t.arrive(true);
    expect(t.failures).toHaveLength(1);
    t.recap.show(content);
    await t.arrive();
    expect(t.loads()).toBe(2);
    expect(t.calls).toEqual(['show Col']);
  });

  it('un chargement raté à la demande ne laisse pas un récapitulatif « ouvert »', async () => {
    const t = setup();
    t.recap.show(content);
    t.recap.showArchive({ kind: 'none' });
    await t.arrive(true);
    expect(t.failures).toHaveLength(1);
    expect(t.recap.open).toBe(false);
    expect(t.calls).toEqual([]);
  });
});
