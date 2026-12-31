/** Własne ikony gier: siatka 48×48, gruby granatowy kontur, płaskie kolory. */
import type { GameId } from '../core/contracts';
import { art } from './art';

const INK = '#1f2147';
const dot = (cx: number, cy: number, r = 2) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}" stroke="none"/>`;
const spade = (x: number, y: number, s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" fill="${INK}" stroke="none" d="M0-7C3-3 7-1 7 3c0 3-4 4-6 1l1 4h-4l1-4c-2 3-6 2-6-1 0-4 4-6 7-10Z"/>`;
const heart = (x: number, y: number) => `<path transform="translate(${x} ${y})" fill="#ff4d6d" stroke="none" d="M0 6C-4 3-7 0-7-3c0-4 5-5 7-1 2-4 7-3 7 1 0 3-3 6-7 9Z"/>`;

export const GAME_ICONS: Record<GameId, string> = {
  // głowa z karteczką na czole
  czolko: `<circle cx="24" cy="29" r="15" fill="#ffd2a8"/>${dot(18, 31)}${dot(30, 31)}<path d="M19 37q5 4 10 0"/><path fill="#fff" d="m9 7 29-3 2 17-29 3Z"/><path d="M20 12c0-5 9-6 9-1 0 3-4 3-4 6" stroke="#7c4dff" stroke-width="3.4"/>${dot(25.6, 20.5, 1.8)}`,
  // uśmiechnięta maska zsunięta z chytrej twarzy
  impostor: `<circle cx="29" cy="20" r="15" fill="#ff5c6c"/><path d="m27 14 7 2m7-3-4 4"/>${dot(31, 19)}${dot(38, 19)}<path d="M30 27q5 1 9-3"/><path fill="#ffe27a" d="M6 22c7 3 16 3 23 0 1 12-4 21-11.500 21S5 34 6 22Z"/><path d="M11 29q2-3 5 0m4 0q2-3 5 0M13 35q5 4 10 0"/>`,
  // globus z pinezką
  'panstwa-miasta': `<circle cx="21" cy="27" r="17" fill="#63c7ff"/><path fill="#6ccf4f" d="M9 17c6 0 11 2 10 6s-6 3-6 8c0 3-3 5-5 3-5-5-4-13 1-17ZM24 33c4-3 11-2 12 0-2 5-6 9-11 10-3-2-3-8-1-10Z"/><path fill="#ff5c6c" d="M36 4c6 0 9 4 9 8 0 6-9 14-9 14s-9-8-9-14c0-4 3-8 9-8Z"/><circle cx="36" cy="12" r="3.200" fill="#fff"/>`,
  // bomba z lontem
  'bomba-jklm': `<path d="M29 17q3-9 11-8" stroke-width="3"/><circle cx="21" cy="29" r="15" fill="#4b4f7c"/><path fill="#4b4f7c" d="m26 12 10 7-3 5-10-7Z"/><path d="M12 27q1-6 7-8" stroke="#fff" stroke-width="3"/><path fill="#ffc928" d="m40 1 2 5 5 1-4 3 2 5-5-3-4 3 1-5-4-3 5-1Z"/>`,
  // butelka sosu z błyskawicą
  'popsauce-jklm': `<path fill="#ff5c6c" d="M19 4h10v6l5 8c2 3 2 5 2 8v15c0 2-2 3-4 3H16c-2 0-4-1-4-3V26c0-3 0-5 2-8l5-8Z"/><path fill="#fff" d="M19 4h10v6H19Z"/><path fill="#ffc928" d="m27 18-11 14h7l-3 11 12-15h-7Z"/>`,
  // dwie karty w wachlarzu
  'poker-holdem': `<g transform="rotate(-14 16 28)"><rect x="6" y="9" width="21" height="31" rx="4" fill="#fff"/>${spade(16.500, 24)}</g><g transform="rotate(12 32 28)"><rect x="22" y="10" width="21" height="31" rx="4" fill="#fff"/>${heart(32.500, 25)}</g>`,
  // kłódka z szyfrem
  szyfranci: `<path d="M14 23v-7c0-14 20-14 20 0v7" stroke-width="5"/><rect x="6" y="21" width="36" height="23" rx="6" fill="#ffc928"/><g fill="#fff"><rect x="11" y="27" width="7" height="11" rx="2"/><rect x="20.500" y="27" width="7" height="11" rx="2"/><rect x="30" y="27" width="7" height="11" rx="2"/></g><path d="M14.500 30v5M22 30h4l-3 6M32 30h3l-2 3h1c2 0 2 3-1 3" stroke-width="1.800"/>`,
  // ołówek i bazgroł
  bazgroly: `<path d="M5 40c5-8 9 5 14-1s-3-9 2-12" stroke="#7c4dff" stroke-width="3.600"/><path fill="#ffc928" d="m20 27 18-20 8 7-18 20Z"/><path fill="#ff8fc7" d="m38 7 2-2c3-3 11 4 8 7l-2 2Z"/><path fill="#ffe2bd" d="m20 27-3 11 11-4Z"/><path fill="${INK}" d="m17 38 1-4 3 3Z"/>`,
  // wielki przycisk z teleturnieju
  teleturniej: `<path fill="#8b8fc4" d="M5 34h38l-3 10H8Z"/><path fill="#d92f45" d="M11 34v-5c0-7 26-7 26 0v5Z"/><ellipse cx="24" cy="28" rx="13" ry="6" fill="#ff5c6c"/><path d="M17 27q3-3 8-3" stroke="#fff"/><path d="M24 4v9M10 9l5 7m23-7-5 7" stroke="#ffc928" stroke-width="3.600"/>`,
  // kapelusz i oczy w ciemności
  mafia: `<path fill="#3b3f6b" d="M12 27h24v7c0 7-6 11-12 11s-12-4-12-11Z"/><path fill="#fff" d="m16 31 7 2c-2 3-6 2-7-2Zm16 0-7 2c2 3 6 2 7-2Z" stroke="none"/><path fill="#5b5f96" d="M13 23 15 8c1-5 6-4 9-2 3-2 8-3 9 2l2 15Z"/><path fill="#ff4d6d" d="M14 17h20l1 6H13Z"/><path fill="#5b5f96" d="M3 24c10-4 32-4 42 0-4 7-38 7-42 0Z"/>`,
  // karta z postacią i znakiem zapytania
  'kto-to': `<rect x="5" y="6" width="28" height="37" rx="5" fill="#8fd3ff"/><circle cx="19" cy="21" r="8" fill="${INK}"/><path fill="${INK}" d="M8 40c1-13 21-13 22 0Z"/><circle cx="35" cy="17" r="11" fill="#ffc928"/><path d="M31 14c0-5 9-5 9 0 0 3-5 3-5 6" stroke-width="3.200"/>${dot(35, 24, 1.900)}`,
  // żarówka: jeden pomysł
  'jedno-slowo': `<path fill="#ffe14d" d="M24 7c9 0 14 6 14 13 0 6-6 9-6 15H16c0-6-6-9-6-15 0-7 5-13 14-13Z"/><path d="M19 35v-9l5 4 5-4v9" stroke-width="2.200"/><rect x="16" y="35" width="16" height="6" rx="2" fill="#b9bce0"/><path d="M19 45h10M24 1v1M6 6l3 3m33-3-3 3M2 22h3m38 0h3" stroke-width="3"/>`,
  // pół na tak, pół na nie
  'prawda-falsz': `<path fill="#6ccf4f" d="M29 5C15-1 3 11 4 24s10 21 20 20Z"/><path fill="#ff5c6c" d="M29 5c10 3 16 11 15 21-1 11-10 19-20 18Z"/><path d="m10 23 4 5 7-10" stroke="#fff" stroke-width="4.200"/><path d="m30 19 9 10m0-10-9 10" stroke="#fff" stroke-width="4.200"/>`,
  // piłka w locie
  kopanka: `<path d="M2 17h9M1 26h8M4 35h9" stroke-width="3.200"/><circle cx="29" cy="24" r="17" fill="#fff"/><path fill="${INK}" d="m29 16 8 6-3 9H24l-3-9Z"/><path d="M29 16V7m8 15 8-3m-11 12 5 8m-15-8-5 8m2-17-8-3"/>`,
  // dom i moneta
  fortuna: `<path fill="#fff" d="M8 22h27v21H8Z"/><path fill="#ff5c6c" d="M3 24 21 7l18 17Z"/><path fill="#8fd3ff" d="M13 29h7v7h-7Z"/><path fill="#c98a5e" d="M25 30h6v13h-6Z"/><circle cx="37" cy="36" r="10" fill="#ffc928"/><path d="M34 32h6l-6 8h6m-6-4h5" stroke-width="2.200"/>`,
  // dwa klocki z literami
  literki: `<g transform="rotate(-10 15 29)"><rect x="3" y="17" width="23" height="23" rx="5" fill="#ffe2a8"/><path d="m9 35 5.500-13L20 35m-9-4h7" stroke-width="3"/></g><g transform="rotate(10 33 20)"><rect x="23" y="9" width="22" height="22" rx="5" fill="#ffc928"/><path d="M29 18h10l-10 9h10m-9-4.500h8" stroke-width="2.800"/>${dot(34, 14, 1.800)}</g>`,
  // karta z truskawką spadająca na stos
  zrzutka: `<path d="M7 9v7m6-12v7" stroke-width="3.200"/><rect x="5" y="34" width="33" height="11" rx="4" fill="#8fd3ff"/><g transform="rotate(14 28 21)"><rect x="17" y="4" width="23" height="32" rx="5" fill="#fff"/><path fill="#ff4d6d" d="M28.500 30c-6-4-9-8-8-13 1-4 6-3 8-2 2-1 7-2 8 2 1 5-2 9-8 13Z"/><path fill="#47b86b" d="m28.500 16-6-3 5-1 1-4 1 4 5 1Z"/></g>`,
  // pionek i kostka
  chinczyk: `<path fill="#4f7cff" d="M9 42c0-10 5-12 7-18h6c2 6 7 8 7 18Z"/><circle cx="19" cy="16" r="9" fill="#4f7cff"/><path d="M15 13q2-3 5-3" stroke="#fff"/><g transform="rotate(12 35 33)"><rect x="27" y="25" width="18" height="18" rx="4" fill="#fff"/>${dot(32, 30, 1.800)}${dot(36, 34, 1.800)}${dot(40, 38, 1.800)}</g>`,
  // as i żeton 21
  blackjack: `<g transform="rotate(-10 18 24)"><rect x="6" y="5" width="24" height="35" rx="4" fill="#fff"/><path d="m12 18 3.500-8L19 18m-5.500-2.500h4" stroke-width="2.200"/>${spade(19, 26)}</g><circle cx="33" cy="33" r="13" fill="#2fb27c"/><path d="M33 20v5m0 16v5M20 33h5m16 0h5" stroke="#fff" stroke-width="3"/><circle cx="33" cy="33" r="8" fill="#fff"/><path d="M28.500 30.500c0-3 5-3 5 0 0 2-5 5-5 7h5m3-6 2-2v8" stroke-width="2"/>`
};

export const gameIcon = (id: GameId): HTMLElement => art(GAME_ICONS[id], 'gicon');
