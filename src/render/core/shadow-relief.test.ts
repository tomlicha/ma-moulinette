import { describe, expect, it } from 'vitest';
import { SHADOW_MEMORY_KEY, ShadowRelief, type ShadowLevel } from './shadow-relief';

function store(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

/** `seconds` d'images de `ms` chacune ; renvoie les paliers franchis. */
function run(r: ShadowRelief, ms: number, seconds: number, atFloor = true, launching = false): ShadowLevel[] {
  const steps: ShadowLevel[] = [];
  for (let t = 0; t < seconds * 1000; t += ms) {
    const next = r.frame(ms, atFloor, launching);
    if (next) steps.push(next);
  }
  return steps;
}

const DAY_MS = 86_400_000;

describe('ShadowRelief', () => {
  it('allège les ombres après quinze secondes lentes, même si la résolution peut encore baisser', () => {
    const r = new ShadowRelief({ store: store() });
    expect(r.level).toBe('full');
    expect(run(r, 50, 14, false)).toEqual([]);
    expect(run(r, 50, 2, false)).toEqual(['reduced']);
    expect(r.off).toBe(false);
  });

  it('les retire ensuite après une minute trop lente au plancher de résolution, une seule fois', () => {
    const r = new ShadowRelief({ store: store() });
    expect(run(r, 50, 15)).toEqual(['reduced']);
    expect(run(r, 50, 59)).toEqual([]);
    expect(run(r, 50, 120)).toEqual(['off']);
    expect(r.off).toBe(true);
  });

  it('les garde allégées tant que la résolution peut encore baisser', () => {
    const r = new ShadowRelief({ store: store() });
    expect(run(r, 80, 300, false)).toEqual(['reduced']);
  });

  it('les garde entières à 30 images par seconde tenues', () => {
    const r = new ShadowRelief({ store: store() });
    expect(run(r, 33.4, 600)).toEqual([]);
  });

  it('ne juge pas le lancement, où le décor se prépare', () => {
    const r = new ShadowRelief({ store: store() });
    expect(run(r, 100, 30, false, true)).toEqual([]);
    expect(run(r, 33.4, 600)).toEqual([]);
  });

  it('les garde après un passage difficile de quelques secondes', () => {
    const r = new ShadowRelief({ store: store() });
    run(r, 66.7, 3);
    expect(run(r, 33.4, 600)).toEqual([]);
  });

  it('repart de zéro après une pause, et après une remontée de résolution pour le retrait', () => {
    const r = new ShadowRelief({ store: store() });
    run(r, 50, 10);
    r.frame(5000, true); // onglet masqué
    expect(run(r, 50, 10)).toEqual([]);
    expect(run(r, 50, 6)).toEqual(['reduced']);
    run(r, 50, 50);
    r.frame(50, false); // la résolution est remontée
    expect(run(r, 50, 50)).toEqual([]);
  });

  it('se souvient du retrait à la sortie suivante, et réessaie les ombres après une semaine', () => {
    const s = store();
    let now = 1_000_000;
    run(new ShadowRelief({ store: s, now: () => now }), 50, 80);
    now += 6 * DAY_MS;
    expect(new ShadowRelief({ store: s, now: () => now }).level).toBe('off');
    now += 2 * DAY_MS;
    expect(new ShadowRelief({ store: s, now: () => now }).level).toBe('full');
  });

  it('ne retient pas l’allègement : la sortie suivante repart avec les ombres entières', () => {
    const s = store();
    run(new ShadowRelief({ store: s }), 50, 20);
    expect(new ShadowRelief({ store: s }).level).toBe('full');
  });

  it('ignore une mémoire illisible, une date absurde ou un stockage refusé', () => {
    for (const raw of ['oui', '{"until":"demain"}', '{"until":9e15}', 'null']) {
      expect(new ShadowRelief({ store: store({ [SHADOW_MEMORY_KEY]: raw }) }).off).toBe(false);
    }
    const refused = {
      getItem: () => {
        throw new Error('refusé');
      },
      setItem: () => {
        throw new Error('refusé');
      },
    };
    expect(run(new ShadowRelief({ store: refused }), 50, 80)).toEqual(['reduced', 'off']);
  });
});
