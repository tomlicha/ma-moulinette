import { describe, expect, it } from 'vitest';
import { StartPromptView } from './start-prompt-view';

describe('StartPromptView', () => {
  const el = { hidden: true, textContent: '' };
  const view = new StartPromptView(el);

  it('invite à pédaler à vélo, à courir sur le tapis, puis se retire', () => {
    view.show('bike');
    expect(el).toEqual({ hidden: false, textContent: 'Pédale pour partir' });
    view.show('run');
    expect(el).toEqual({ hidden: false, textContent: 'Cours pour partir' });
    view.show('bike', true);
    expect(el.textContent).toBe('Pédale pour lancer ta séance');
    view.show('run', true);
    expect(el.textContent).toBe('Cours pour lancer ta séance');
    view.show(undefined);
    expect(el.hidden).toBe(true);
  });
});
