import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftText, NearRiders } from './near-riders';

describe('draftText', () => {
  it('montre l’aspiration à partir de 3 % d’air épargné, arrondi', () => {
    expect(draftText(0)).toBe('');
    expect(draftText(0.02)).toBe('');
    expect(draftText(0.03)).toBe('Aspiration 3 %');
    expect(draftText(0.224)).toBe('Aspiration 22 %');
    expect(draftText(0.35)).toBe('Aspiration 35 %');
  });
});

/** Un élément réduit à ce que l'encart touche (pas de DOM dans les tests unitaires). */
interface FakeElement {
  className: string;
  textContent: string;
  innerHTML: string;
  hidden: boolean;
  style: { background: string };
  children: FakeElement[];
  classList: { toggle: () => void };
  append(...nodes: FakeElement[]): void;
  replaceChildren(...nodes: FakeElement[]): void;
  setAttribute: () => void;
  addEventListener: () => void;
}

function element(): FakeElement {
  return {
    className: '',
    textContent: '',
    innerHTML: '',
    hidden: false,
    style: { background: '' },
    children: [],
    classList: { toggle: () => {} },
    append(...nodes: FakeElement[]) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes: FakeElement[]) {
      this.children = nodes;
    },
    setAttribute: () => {},
    addEventListener: () => {},
  };
}

describe('pastille d’un coureur proche', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('suit la couleur de son maillot, même arrivée après sa ligne', () => {
    vi.stubGlobal('document', { createElement: element });
    const host = element();
    const list = new NearRiders(host as unknown as HTMLElement);
    const rider = { slot: 2, name: 'Nadia', gapM: 140, x: 0, z: 0 };
    const dot = () => host.children[0]!.children[0]!.children[0]!.style.background;
    list.set({ ahead: [rider], behind: [] }, 0, 0);
    expect(dot()).toBe('hsl(85 70% 52%)');
    list.set({ ahead: [{ ...rider, jerseyColor: 0xff6b5a }], behind: [] }, 0, 1000);
    expect(dot()).toBe('#ff6b5a');
    list.set({ ahead: [rider], behind: [] }, 0, 2000);
    expect(dot()).toBe('hsl(85 70% 52%)');
  });
});
