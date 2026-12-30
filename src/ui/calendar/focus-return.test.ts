import { describe, expect, it } from 'vitest';
import { FocusReturn } from './focus-return';

/** Une page : un bouton caché (la caméra n'est pas revenue) ne prend pas le focus. */
function page() {
  const body = {};
  const doc = { activeElement: body as unknown, body };
  const button = (over: { hidden?: boolean; isConnected?: boolean } = {}) => {
    const b = {
      hidden: false,
      isConnected: true,
      placed: true,
      focus: () => {
        if (b.placed && !b.hidden && b.isConnected) doc.activeElement = b;
      },
      ...over,
    };
    return b;
  };
  /** Ce qui est sur le mur, qu'on quitte. */
  const onWall = new Set<unknown>();
  return { doc, button, onWall, back: new FocusReturn(doc, { contains: (n: unknown) => onWall.has(n) }) };
}

describe('le focus revient à qui a ouvert le mur', () => {
  it('tout de suite s’il se voit', () => {
    const { doc, button, back } = page();
    const [opener, door] = [button(), button()];
    back.want(opener, door);
    expect(doc.activeElement).toBe(opener);
  });

  it('dès que la caméra l’a ramené à l’écran', () => {
    const { doc, button, back } = page();
    const [opener, door] = [button(), button()];
    opener.placed = false;
    back.want(opener, door);
    back.retry();
    expect(doc.activeElement).toBe(doc.body);
    opener.placed = true;
    back.retry();
    expect(doc.activeElement).toBe(opener);
    // Une fois rendu, il n'est plus repris.
    doc.activeElement = doc.body;
    back.retry();
    expect(doc.activeElement).toBe(doc.body);
  });

  it('à la porte quand l’ouvreur n’est plus là : enseigne retirée, nom redessiné, rien', () => {
    for (const gone of [{ hidden: true }, { isConnected: false }]) {
      const { doc, button, back } = page();
      const door = button();
      back.want(button(gone), door);
      expect(doc.activeElement).toBe(door);
    }
    const { doc, button, back } = page();
    const door = button();
    back.want(undefined, door);
    expect(doc.activeElement).toBe(door);
  });

  it('un mur ouvert sans focus (Safari au doigt) : la page n’est pas un ouvreur, la porte le reçoit', () => {
    const { doc, button, back } = page();
    const door = button();
    back.want(doc.body as never, door);
    expect(doc.activeElement).toBe(door);
  });

  it('le focus resté sur un bouton du mur caché (WebKit ne l’a pas encore retiré) ne compte pas', () => {
    const { doc, button, onWall, back } = page();
    const [poster, opener, door] = [button(), button(), button()];
    onWall.add(poster);
    doc.activeElement = poster;
    opener.placed = false;
    back.want(opener, door);
    opener.placed = true;
    back.retry();
    expect(doc.activeElement).toBe(opener);
  });

  it('ne reprend jamais un focus posé ailleurs', () => {
    const { doc, button, back } = page();
    const [opener, door, elsewhere] = [button(), button(), button()];
    opener.placed = false;
    back.want(opener, door);
    elsewhere.focus();
    opener.placed = true;
    back.retry();
    expect(doc.activeElement).toBe(elsewhere);
  });
});
