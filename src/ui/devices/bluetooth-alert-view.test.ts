import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BluetoothGuide } from '../../infra/sensors/ble/bluetooth-problem';
import { BluetoothAlertView } from './bluetooth-alert-view';
import { stepArt } from './bluetooth-art';

/** Un élément réduit à ce que la vue touche (pas de DOM dans les tests unitaires). */
function element() {
  const listeners = new Map<string, () => void>();
  return {
    hidden: false,
    open: false,
    textContent: '',
    innerHTML: '',
    href: '',
    children: [] as unknown[],
    append(...nodes: unknown[]) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes: unknown[]) {
      this.children = nodes;
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
    addEventListener: (type: string, fn: () => void) => void listeners.set(type, fn),
    fire: (type: string) => listeners.get(type)?.(),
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

const guide = (more: Partial<BluetoothGuide> = {}): BluetoothGuide => ({ title: 'T', steps: [{ art: 'switch', text: 'un' }], ...more });

describe('BluetoothAlertView', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('montre le titre, chaque étape avec son dessin, et le lien des réglages', async () => {
    const { el, view } = setup();
    view.onScreen(true);
    view.show(guide({ title: 'Titre', settingsUrl: 'ms-settings:bluetooth' }));
    expect(el('bt-alert').open).toBe(true);
    expect(el('bt-alert-title').textContent).toBe('Titre');
    // Les dessins arrivent à la demande : la phrase, elle, est là tout de suite.
    await vi.waitFor(() => expect(el('bt-alert-steps').children).toMatchObject([{ children: [{ innerHTML: stepArt('switch') }, { textContent: 'un' }] }]));
    expect(el('bt-alert-permission').hidden).toBe(true);
    expect(el('bt-alert-settings')).toMatchObject({ hidden: false, href: 'ms-settings:bluetooth' });
    expect(el('bt-alert-copy').hidden).toBe(true);
  });

  it('montre la capture à la place du dessin, et le lien des autorisations', () => {
    const { el, view } = setup();
    view.show(guide({ steps: [{ art: 'permission', text: 'deux', photo: 'mac-confidentialite' }], permissionUrl: 'x-apple.systempreferences:p' }));
    expect(el('bt-alert-steps').children).toMatchObject([{ children: [{ src: expect.stringContaining('mac-confidentialite'), alt: '', width: 554 }, { textContent: 'deux' }] }]);
    expect(el('bt-alert-permission')).toMatchObject({ hidden: false, href: 'x-apple.systempreferences:p' });
  });

  it('n’ouvre la modale que sur son écran, la ferme en partant, la rouvre au retour', () => {
    const { el, view } = setup();
    view.show(guide());
    expect(el('bt-alert').open).toBe(false);
    view.onScreen(true);
    expect(el('bt-alert').open).toBe(true);
    view.onScreen(false);
    expect(el('bt-alert').open).toBe(false);
    view.onScreen(true);
    expect(el('bt-alert').open).toBe(true);
  });

  it.each(['bouton Fermer', 'Échap'])('écartée (%s), elle reste fermée jusqu’à ce que le problème soit redit', (how) => {
    const { el, view } = setup();
    view.onScreen(true);
    view.show(guide());
    if (how === 'Échap') {
      el('bt-alert').fire('cancel');
      el('bt-alert').close(); // ce que fait le navigateur après `cancel`
    } else el('bt-alert-close').fire('click');
    view.onScreen(true);
    expect(el('bt-alert').open).toBe(false);
    view.show(guide());
    expect(el('bt-alert').open).toBe(true);
    view.show(undefined);
    expect(el('bt-alert').open).toBe(false);
  });

  it('relance la vérification', () => {
    const { el, recheck } = setup();
    el('bt-alert-retry').fire('click');
    expect(recheck).toHaveBeenCalledOnce();
  });

  it('copie l’adresse du réglage', async () => {
    const { el, view, writeText } = setup();
    view.show(guide({ copyAddress: 'chrome://x' }));
    expect(el('bt-alert-settings').hidden).toBe(true);
    el('bt-alert-copy').fire('click');
    await Promise.resolve();
    expect(writeText).toHaveBeenCalledWith('chrome://x');
    expect(el('bt-alert-copy').textContent).toBe('Adresse copiée');
  });

  it('montre l’adresse quand le presse-papiers est refusé', async () => {
    const { el, view } = setup(vi.fn(async () => Promise.reject(new Error('refus'))));
    view.show(guide({ copyAddress: 'chrome://x' }));
    el('bt-alert-copy').fire('click');
    await new Promise((r) => setTimeout(r));
    expect(el('bt-alert-copy').textContent).toBe('chrome://x');
  });
});
