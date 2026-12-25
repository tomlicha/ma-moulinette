import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { ordinaryDay } = createRequire(import.meta.url)('./days.cjs');

describe('jours à défi des carnets pré-remplis', () => {
  it('recule Noël, le réveillon et le 29 février au jour ordinaire d’avant', () => {
    expect(['2026-12-25', '2026-12-31', '2028-02-29'].map(ordinaryDay)).toEqual(['2026-12-23', '2026-12-29', '2028-02-27']);
  });

  it('laisse les autres jours', () => {
    expect(ordinaryDay('2026-12-24')).toBe('2026-12-24');
  });

  it('tient seule une fois injectée dans la page', () => {
    expect(new Function(`return (${ordinaryDay})('2026-12-25')`)()).toBe('2026-12-23');
  });
});
