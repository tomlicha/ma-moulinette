import { locale } from '../../shared/i18n/tr';
import { byId } from '../shared/dom';

/** Le journal des événements : une ligne datée chacun, gardé dans la page sans être affiché. */
export class LogView {
  private readonly pre = byId('log');

  append(message: string): void {
    const ts = new Date().toLocaleTimeString(locale());
    this.pre.textContent += `${ts}  ${message}\n`;
  }
}
