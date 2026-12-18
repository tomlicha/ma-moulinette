import { describe, expect, it } from 'vitest';
import { SHADOW_MEMORY_KEY, ShadowRelief } from './shadow-relief';

function store(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

/** `seconds` d'images de `ms` chacune ; renvoie combien de fois les ombres ont été retirées. */
function run(r: ShadowRelief, ms: number, seconds: number, atFloor = true): number {
  let dropped = 0;
  for (let t = 0; t < seconds * 1000; t += ms) if (r.frame(ms, atFloor)) dropped++;
  return dropped;
}

const DAY_MS = 86_400_000;

describe('ShadowRelief', () => {
  it('retire les ombres après une minute trop lente au plancher de résolution, une seule fois', () => {
    const r = new ShadowRelief({ store: store() });
    expect(r.off).toBe(false);
    expect(run(r, 50, 59)).toBe(0);
    expect(run(r, 50, 120)).toBe(1);
    expect(r.off).toBe(true);
  });

  it('les garde quand la résolution peut encore baisser', () => {
    const r = new ShadowRelief({ store: store() });
    expect(run(r, 80, 300, false)).toBe(0);
  });

  it('les garde à 30 images par seconde tenues', () => {
    const r = new ShadowRelief({ store: store() });
    expect(run(r, 33.4, 600)).toBe(0);
  });

  it('les garde après un passage difficile de quelques secondes (départ d’une sortie)', () => {
    const r = new ShadowRelief({ store: store() });
    run(r, 66.7, 12);
    expect(run(r, 33.4, 600)).toBe(0);
  });

  it('repart de zéro après une pause ou une remontée de résolution', () => {
    const r = new ShadowRelief({ store: store() });
    run(r, 50, 50);
    r.frame(5000, true); // onglet masqué
    expect(run(r, 50, 50)).toBe(0);
    r.frame(50, false); // la résolution est remontée
    expect(run(r, 50, 50)).toBe(0);
  });

  it('s’en souvient à la sortie suivante, et réessaie les ombres après une semaine', () => {
    const s = store();
    let now = 1_000_000;
    run(new ShadowRelief({ store: s, now: () => now }), 50, 61);
    now += 6 * DAY_MS;
    expect(new ShadowRelief({ store: s, now: () => now }).off).toBe(true);
    now += 2 * DAY_MS;
    expect(new ShadowRelief({ store: s, now: () => now }).off).toBe(false);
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
    expect(run(new ShadowRelief({ store: refused }), 50, 61)).toBe(1);
  });
});
