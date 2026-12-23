import { byId as $ } from '../shared/dom';

/**
 * Passe l'accueil du garage à l'ancien menu et retour (home.css : `data-home` sur la page). Les deux montrent les mêmes
 * éléments, déjà branchés : la Vue les déplace, sans rien recréer. Le bouton de l'en-tête signale la demande.
 */
export function setupHomeStyle(toggle: () => void): (classic: boolean) => void {
  const button = $('home-style-chip');
  const label = button.querySelector('span')!;
  const text = $('home-title').parentElement!;
  const nav = $('home-course-prev').parentElement!;
  const next = $('home-course-next');
  const tripText = $('home-trip-course').parentElement!;
  const trip = $('home-ride').parentElement!;
  const courseHead = $('home-courses').querySelector('.garage-panel-head')!;
  const account = $('garage-computer-account');
  const header = button.parentElement!;
  const computer = $('garage-journey-body');
  const seances = $('home-seances-title');
  const board = seances.previousElementSibling as HTMLElement;
  button.addEventListener('click', toggle);
  let shown = false; // la page est écrite pour le garage

  return (classic) => {
    document.documentElement.dataset.home = classic ? 'classic' : 'garage';
    label.textContent = classic ? 'Le garage' : 'Ancien menu';
    button.setAttribute('aria-label', classic ? 'Revenir au garage' : 'Revenir à l’ancien menu');
    if (classic === shown) return;
    shown = classic;
    board.hidden = classic;
    seances.classList.toggle('home-kicker', classic);
    seances.textContent = classic ? 'Séances' : 'Ta séance';
    if (classic) {
      text.append($('home-desc'), $('home-credit'));
      trip.before(text, nav);
      trip.prepend(tripText);
      header.append(account);
    } else {
      courseHead.prepend(text);
      courseHead.after($('home-desc'), $('home-credit'));
      trip.prepend(nav);
      next.before(tripText);
      computer.append(account);
    }
  };
}
