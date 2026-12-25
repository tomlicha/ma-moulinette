import { byId } from '../shared/dom';

/**
 * Les réglages du son : la section « Son » du menu de la sortie (un interrupteur, un volume), et le même interrupteur au
 * garage, qui fait du bruit lui aussi. La Vue affiche et signale, sans rien décider.
 */
export function setupSoundView(initial: { on: boolean; volume: number }, on: { toggled(on: boolean): void; volume(volume: number): void }): void {
  const toggle = byId<HTMLInputElement>('sound-toggle');
  const slider = byId<HTMLInputElement>('sound-volume');
  const chip = byId<HTMLButtonElement>('home-sound');
  const show = () => {
    byId('sound-out').textContent = `${slider.value} %`;
    slider.disabled = !toggle.checked;
    chip.setAttribute('aria-checked', String(toggle.checked));
  };
  const toggled = () => {
    show();
    on.toggled(toggle.checked);
  };
  toggle.checked = initial.on;
  slider.value = String(Math.round(initial.volume * 100));
  show();
  chip.hidden = false;
  toggle.addEventListener('change', toggled);
  chip.addEventListener('click', () => {
    toggle.checked = !toggle.checked;
    toggled();
  });
  slider.addEventListener('input', () => {
    show();
    on.volume(Number(slider.value) / 100);
  });
}
