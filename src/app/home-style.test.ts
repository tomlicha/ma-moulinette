import { describe, expect, it } from 'vitest';
import { HomeStyle } from './home-style';

const memory = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('HomeStyle', () => {
  it('montre le garage tant que rien n’est choisi', () => {
    expect(new HomeStyle(memory()).classic).toBe(false);
  });

  it('garde le choix de l’ancien menu sur l’appareil, et le retour au garage', () => {
    const store = memory();
    new HomeStyle(store).toggle();
    const again = new HomeStyle(store);
    expect(again.classic).toBe(true);
    again.toggle();
    expect(new HomeStyle(store).classic).toBe(false);
  });

  it('prévient ceux qui écoutent, dans l’ordre', () => {
    const style = new HomeStyle(memory());
    const seen: string[] = [];
    style.onChange(() => seen.push(`vue ${style.classic}`));
    style.onChange(() => seen.push('garage'));
    style.toggle();
    expect(seen).toEqual(['vue true', 'garage']);
  });

  it('vaut pour la session quand le stockage est bloqué', () => {
    const blocked = () => {
      throw new Error('bloqué');
    };
    const style = new HomeStyle({ getItem: blocked, setItem: blocked });
    style.toggle();
    expect(style.classic).toBe(true);
  });
});
