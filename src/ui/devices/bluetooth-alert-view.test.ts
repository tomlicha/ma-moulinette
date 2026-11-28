import { afterEach, describe, expect, it, vi } from 'vitest';
import { BluetoothAlertView } from './bluetooth-alert-view';

/** Un élément réduit à ce que la vue touche (pas de DOM dans les tests unitaires). */
function element() {
  const listeners: Array<() => void> = [];
  return {
    hidden: true,
    textContent: '',
    href: '',
    children: [] as unknown[],
    replaceChildren(...nodes: unknown[]) {
      this.children = nodes;
    },
    addEventListener: (_: string, fn: () => void) => void listeners.push(fn),
    click: () => listeners.forEach((fn) => fn()),
  };
}

function setup(writeText = vi.fn(async () => {})) {
  const elements = new Map<string, ReturnType<typeof element>>();
  const el = (id: string) => elements.get(id) ?? elements.set(id, element()).get(id)!;
  vi.stubGlobal('document', { getElementById: el, createElement: element });
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const recheck = vi.fn();
  return { el, recheck, writeText, view: new BluetoothAlertView(recheck) };
}

describe('BluetoothAlertView', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('affiche le titre, les étapes et le lien des réglages', () => {
    const { el, view } = setup();
    view.show({ title: 'Titre', steps: ['un', 'deux'], settingsUrl: 'ms-settings:bluetooth' });
    expect(el('bt-alert').hidden).toBe(false);
    expect(el('bt-alert-title').textContent).toBe('Titre');
    expect(el('bt-alert-steps').children).toHaveLength(2);
    expect(el('bt-alert-settings')).toMatchObject({ hidden: false, href: 'ms-settings:bluetooth' });
    expect(el('bt-alert-copy').hidden).toBe(true);
  });

  it('copie l’adresse du réglage', async () => {
    const { el, view, writeText } = setup();
    view.show({ title: 'T', steps: [], copyAddress: 'chrome://x' });
    expect(el('bt-alert-settings').hidden).toBe(true);
    el('bt-alert-copy').click();
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith('chrome://x');
    expect(el('bt-alert-copy').textContent).toBe('Adresse copiée');
  });

  it('montre l’adresse quand le presse-papiers est refusé', async () => {
    const { el, view } = setup(vi.fn(async () => Promise.reject(new Error('refus'))));
    view.show({ title: 'T', steps: [], copyAddress: 'chrome://x' });
    el('bt-alert-copy').click();
    await new Promise((r) => setTimeout(r));
    expect(el('bt-alert-copy').textContent).toBe('chrome://x');
  });

  it('se ferme, se referme sans problème, et relance la vérification', () => {
    const { el, view, recheck } = setup();
    view.show({ title: 'T', steps: [] });
    el('bt-alert-close').click();
    expect(el('bt-alert').hidden).toBe(true);
    view.show({ title: 'T', steps: [] });
    view.show(undefined);
    expect(el('bt-alert').hidden).toBe(true);
    el('bt-alert-retry').click();
    expect(recheck).toHaveBeenCalledOnce();
  });
});
