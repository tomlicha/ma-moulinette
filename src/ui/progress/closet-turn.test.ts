import { describe, expect, it } from 'vitest';
import { ClosetTurn } from './closet-turn';

const make = () => {
  const seen: number[] = [];
  return { seen, turn: new ClosetTurn((deg) => seen.push(deg)) };
};

describe('ClosetTurn', () => {
  it('suit le pointeur enfoncé : un degré par pixel, vers la droite comme vers la gauche', () => {
    const { seen, turn } = make();
    turn.press(1, 100);
    turn.move(1, 130);
    turn.move(1, 90);
    expect(seen).toEqual([30, 350]);
  });

  it('ne tourne pas sans appui, après le relâchement, ni pour un second doigt', () => {
    const { seen, turn } = make();
    turn.move(1, 50);
    turn.press(1, 100);
    turn.press(2, 300);
    turn.move(2, 400);
    turn.release(2);
    turn.move(1, 110);
    turn.release(1);
    turn.move(1, 200);
    expect(seen).toEqual([10]);
  });

  it('tourne d’un huitième de tour par flèche et fait le tour complet', () => {
    const { seen, turn } = make();
    for (let i = 0; i < 8; i++) turn.step(1);
    turn.step(-1);
    expect(seen).toEqual([45, 90, 135, 180, 225, 270, 315, 0, 315]);
  });

  it('revient de trois quarts à la remise à zéro, sans appui resté en cours', () => {
    const { seen, turn } = make();
    turn.press(1, 0);
    turn.move(1, 60);
    turn.reset();
    turn.move(1, 90);
    expect(turn.degrees).toBe(0);
    expect(seen).toEqual([60]);
  });
});
