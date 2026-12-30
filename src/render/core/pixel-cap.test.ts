import { describe, expect, it } from 'vitest';
import { capPixelRatio } from './pixel-cap';

const renderer = () => {
  const asked: number[] = [];
  return { asked, setPixelRatio: (ratio: number) => void asked.push(ratio) };
};

describe('capPixelRatio', () => {
  it('plafonne toute densité demandée ensuite', () => {
    const r = renderer();
    capPixelRatio(r, 0.5);
    for (const ratio of [2, 1, 0.25]) r.setPixelRatio(ratio);
    expect(r.asked).toEqual([0.5, 0.5, 0.25]);
  });

  it('sans plafond, ne touche à rien', () => {
    const r = renderer();
    const own = r.setPixelRatio;
    capPixelRatio(r, undefined);
    expect(r.setPixelRatio).toBe(own);
  });
});
