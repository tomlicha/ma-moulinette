import { byId } from '../shared/dom';

/** La section « Son » du menu de la sortie : un interrupteur et un volume. Elle affiche et signale, sans rien décider. */
export function setupSoundView(initial: { on: boolean; volume: number }, on: { toggled(on: boolean): void; volume(volume: number): void }): void {
  const toggle = byId<HTMLInputElement>('sound-toggle');
  const slider = byId<HTMLInputElement>('sound-volume');
  const show = () => {
    byId('sound-out').textContent = `${slider.value} %`;
    slider.disabled = !toggle.checked;
  };
  toggle.checked = initial.on;
  slider.value = String(Math.round(initial.volume * 100));
  show();
  toggle.addEventListener('change', () => {
    show();
    on.toggled(toggle.checked);
  });
  slider.addEventListener('input', () => {
    show();
    on.volume(Number(slider.value) / 100);
  });
}
