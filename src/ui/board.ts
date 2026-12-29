import { h } from './dom';
import '../styles/plansze.css';

// Oczka na siatce 3×3 dla ścianek 1–6.
const PIPS = [[5], [3, 7], [3, 5, 7], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
// Obrót kostki [x, y], który ustawia daną ściankę przodem.
const FACE: [number, number][] = [[0, 0], [0, -90], [-90, 0], [90, 0], [0, 90], [0, 180]];

/** Kości 3D. `show` toczy je tylko wtedy, gdy zmienił się numer rzutu. */
export function dice(count: number) {
  const cubes = Array.from({ length: count }, () => h('div', { class: 'die' },
    PIPS.map((pips, v) => h('div', { class: `die-face f${v + 1}` }, pips.map((p) => h('i', { style: `grid-area:${Math.ceil(p / 3)} / ${((p - 1) % 3) + 1}` }))))));
  const el = h('div', { class: 'dice', role: 'img', 'aria-label': 'Kości' }, cubes.map((c) => h('div', { class: 'die-box' }, c)));
  let last: number | null = null;
  return {
    el,
    show(values: (number | null)[], roll: number) {
      const fresh = last !== null && roll !== last;
      last = roll;
      el.setAttribute('aria-label', values[0] ? `Wyrzucono ${values.join(' i ')}` : 'Kości przed rzutem');
      cubes.forEach((cube, i) => {
        const [x, y] = FACE[(values[i] ?? i + 1) - 1];
        const spins = (roll + i) * 360;
        cube.style.transform = `rotateX(${x + spins}deg) rotateY(${y + spins * (i ? -1 : 1)}deg)`;
        if (fresh) cube.parentElement!.animate?.([{ translate: '0 0' }, { translate: '0 -26px' }, { translate: '0 0' }, { translate: '0 -8px' }, { translate: '0 0' }], { duration: 900, easing: 'ease-out' });
      });
    }
  };
}

export type Spot = [number, number];

/** Ustawia pionek na siatce n×n; przy zmianie przeskakuje przez kolejne punkty `path`. */
export function movePawn(el: HTMLElement, n: number, to: Spot, path: Spot[] = []): void {
  const css = ([x, y]: Spot) => ({ left: `${((x + 0.5) / n) * 100}%`, top: `${((y + 0.5) / n) * 100}%` });
  const from = el.dataset.at;
  el.dataset.at = to.join(',');
  Object.assign(el.style, css(to));
  if (from === undefined || from === el.dataset.at || !el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const stops = [from.split(',').map(Number) as Spot, ...(path.length ? path : [to])];
  const frames: Keyframe[] = [];
  stops.forEach((s, i) => {
    if (i) {
      const [a, b] = [stops[i - 1], s];
      frames.push({ ...css([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), scale: '1.35' });
    }
    frames.push({ ...css(s), scale: '1' });
  });
  // Start po obrocie kości.
  el.animate(frames, { duration: Math.min(1400, 190 * (stops.length - 1) + 120), delay: path.length ? 800 : 0, fill: 'backwards' });
}
