/** La pastille « Calendrier » de l'en-tête (ancien menu), posée avant celle des appareils. Ses styles : calendar.css. */
import { tr } from '../../shared/i18n/tr';

export function setupCalendarChip(before: HTMLElement): HTMLButtonElement {
  const chip = document.createElement('button');
  chip.id = 'home-calendar-chip';
  chip.type = 'button';
  chip.className = 'home-chip chip-calendar';
  chip.setAttribute('aria-haspopup', 'dialog');
  chip.setAttribute('aria-label', tr('Calendrier'));
  chip.innerHTML =
    '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg><span class="calendar-label"></span>';
  chip.querySelector('.calendar-label')!.textContent = tr('Calendrier');
  before.before(chip);
  return chip;
}
