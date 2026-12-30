import '../styles/arcade.css';

/** Własne rysunki (stałe SVG w kodzie, więc innerHTML jest tu bezpieczne). */
export function art(svg: string, cls = 'art'): HTMLElement {
  const el = document.createElement('span');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg viewBox="0 0 48 48" fill="none" stroke="#1f2147" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${svg}</svg>`;
  return el;
}

const seeds = (dots: string) => `<g fill="#fff6c2" stroke="none">${dots}</g>`;
export const FRUIT_ART = [
  // truskawka
  `<path fill="#ff4d6d" d="M24 44C12 36 6 27 7 19c1-6 8-8 17-6 9-2 16 0 17 6 1 8-5 17-17 25Z"/><path fill="#47b86b" d="M24 14 14 9l8-1 2-5 2 5 8 1-10 5Z"/>${seeds('<circle cx="16" cy="22" r="1.6"/><circle cx="24" cy="26" r="1.6"/><circle cx="32" cy="22" r="1.6"/><circle cx="20" cy="33" r="1.6"/><circle cx="29" cy="33" r="1.6"/>')}`,
  // jagody
  `<circle fill="#5b6cff" cx="17" cy="29" r="12"/><circle fill="#7d8bff" cx="32" cy="31" r="10"/><circle fill="#4450d8" cx="28" cy="16" r="10"/><path d="m28 12 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#c9cfff"/>`,
  // kiwi
  `<circle fill="#8a5a2b" cx="24" cy="24" r="19"/><circle fill="#9bd64a" cx="24" cy="24" r="15" stroke="none"/><circle fill="#f4ffd6" cx="24" cy="24" r="5" stroke="none"/><g fill="#1f2147" stroke="none"><circle cx="24" cy="15" r="1.5"/><circle cx="33" cy="24" r="1.5"/><circle cx="24" cy="33" r="1.5"/><circle cx="15" cy="24" r="1.5"/><circle cx="31" cy="17" r="1.5"/><circle cx="31" cy="31" r="1.5"/><circle cx="17" cy="31" r="1.5"/><circle cx="17" cy="17" r="1.5"/></g>`,
  // cytryna
  `<path fill="#ffd93d" d="M5 27c1-10 10-17 21-17 6 0 9 2 13 2 4 1 5 4 4 8 0 11-9 19-20 19-6 0-9-2-13-2-4-1-6-5-5-10Z"/><path stroke="#fff6c2" d="M13 25c2-5 6-8 11-9"/>`
];
export const BASKET_ART = '<path fill="#f0b463" d="M8 22h32l-4 20H12Z"/><path d="M14 22c0-9 4-15 10-15s10 6 10 15M10 30h28M12 36h24M19 22l2 20M29 22l-2 20"/>';
