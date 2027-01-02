import { describe, expect, it } from 'vitest';
import { DialogLife } from './dialog-life';

/** Une boîte de dialogue dont l'évènement « close » attend, comme celui du navigateur. */
function setup() {
  const log: string[] = [];
  const events: (() => void)[] = [];
  const dialog = {
    open: false,
    showModal() {
      this.open = true;
    },
    close() {
      if (!this.open) return;
      this.open = false;
      events.push(() => life.settle());
    },
  };
  const life: DialogLife = new DialogLife({ dialog, mark: (open) => log.push(`mark ${open}`), tidy: () => log.push('tidy') });
  const deliver = () => events.splice(0).forEach((e) => e());
  return { life, dialog, log, deliver };
}

describe('DialogLife', () => {
  it('ne marque le panneau ouvert que tant que l’écran est montré', () => {
    const { life, log } = setup();
    expect(log).toEqual([]);
    life.show();
    life.shut();
    expect(log).toEqual(['mark true', 'mark false', 'tidy']);
  });

  it('range une seule fois, même quand l’évènement « close » suit', () => {
    const { life, log, deliver } = setup();
    life.show();
    life.shut();
    deliver();
    expect(log.filter((l) => l === 'tidy')).toHaveLength(1);
  });

  it('laisse ouvert un écran rouvert avant l’évènement « close »', () => {
    const { life, dialog, log, deliver } = setup();
    life.show();
    life.shut();
    life.show();
    deliver();
    expect(dialog.open).toBe(true);
    expect(log.at(-1)).toBe('mark true');
  });

  it('range quand le navigateur ferme lui-même (Échap)', () => {
    const { life, dialog, log, deliver } = setup();
    life.show();
    dialog.close();
    deliver();
    expect(log).toEqual(['mark true', 'mark false', 'tidy']);
  });
});
