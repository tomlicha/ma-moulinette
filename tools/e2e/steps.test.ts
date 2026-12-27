import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { Steps } = createRequire(import.meta.url)('./lib.cjs');

/** Des instantanés donnés dans l'ordre (le dernier se répète), comme une page qui change entre deux lectures. */
const reading = (...values: string[]) => new Steps(async (label: string) => ({ label, balance: values.length > 1 ? values.shift() : values[0] }));

describe('relevé des étapes : attendre une valeur qui peut s’effacer', () => {
  it('garde l’instantané qui remplit l’attente, même si la valeur s’efface ensuite', async () => {
    const steps = reading('–', '48/52', '–');
    await steps.markWhen('en séance', { balance: /^48\/52$/ }, 2000);
    expect(steps.failures).toEqual([]);
    expect(steps.last.balance).toBe('48/52');
  });

  it('échoue, avec la dernière valeur lue, si elle ne vient jamais', async () => {
    const steps = reading('–');
    await steps.markWhen('en séance', { balance: /^48\/52$/ }, 300);
    expect(steps.failures).toEqual(['« en séance » : balance = "–", attendu /^48\\/52$/']);
    expect(steps.list).toHaveLength(1);
  });
});
