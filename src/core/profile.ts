/** Wygląd gracza (widzą go wszyscy) i ustawienia aplikacji (tylko to urządzenie). */
import { load, save } from './storage';

export const AVATARS = ['🦊', '🐱', '🐶', '🐼', '🐸', '🐵', '🦁', '🐯', '🐨', '🐰', '🐻', '🐷', '🐮', '🐔', '🐧', '🦉', '🦄', '🐲', '🦖', '🐙', '🦈', '🐝', '🦋', '🐢', '🦝', '🦦', '🦔', '🐺', '👽', '🤖', '👻', '💀', '🤡', '🎃', '😎', '🤠', '🥸', '🧙', '🥷', '🦸', '👑', '🎩', '🔥', '⚡', '🌈', '⭐', '🍀', '🍄', '🍕', '🍔', '🌮', '🥟', '🍩', '🥑', '⚽', '🏀', '🎮', '🎸', '🚀', '💎'];
export const SHAPES = ['Koło', 'Kwadrat', 'Sześciokąt', 'Tarcza', 'Kropla'];
export const TITLES = ['', 'Mistrz imprezy', 'Król blefu', 'Zawsze impostor', 'Słownik chodzący', 'Ostatni na mecie', 'Szybkie palce', 'Encyklopedia', 'Artysta', 'Farciarz', 'Czarny koń', 'Nowicjusz', 'Weteran', 'Szef ekipy', 'Gaduła', 'Cicha woda', 'Janusz strategii', 'Królowa dramatu', 'Łowca punktów', 'Tylko dla snacków'];
export const REACTIONS = ['👍', '😂', '😮', '😡', '🔥', '👏', '🤔', '😭'];

export interface Look {
  /** -1 = numer gracza zamiast emoji. */
  avatar: number;
  shape: number;
  title: number;
}

const int = (v: unknown, min: number, max: number, fallback: number): number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : fallback;

/** Przyjmuje dane z sieci: wszystko spoza zakresu wraca do wartości domyślnych. */
export function cleanLook(input: unknown): Look {
  const o = (input ?? {}) as Partial<Look>;
  return {
    avatar: int(o.avatar, -1, AVATARS.length - 1, -1),
    shape: int(o.shape, 0, SHAPES.length - 1, 0),
    title: int(o.title, 0, TITLES.length - 1, 0)
  };
}

export interface Prefs {
  theme: 'auto' | 'light' | 'dark';
  bg: 'party' | 'sunset' | 'ocean' | 'forest' | 'plain';
  text: 'normal' | 'big' | 'huge';
  motion: boolean;
  volume: 0 | 1 | 2 | 3;
  vibration: boolean;
  reactions: boolean;
}

const DEFAULTS: Prefs = { theme: 'light', bg: 'plain', text: 'normal', motion: true, volume: 2, vibration: true, reactions: true };

function read<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...(JSON.parse(load(key) ?? '{}') as Partial<T>) };
  } catch {
    return fallback;
  }
}

export const getLook = (): Look => cleanLook(read('pyknijmy_look', { avatar: -1, shape: 0, title: 0 }));
export const saveLook = (look: Look): void => save('pyknijmy_look', JSON.stringify(look));

let prefs = read<Prefs>('pyknijmy_prefs', DEFAULTS);
export const getPrefs = (): Prefs => prefs;
export function setPrefs(patch: Partial<Prefs>): void {
  prefs = { ...prefs, ...patch };
  save('pyknijmy_prefs', JSON.stringify(prefs));
  applyPrefs();
}

const dark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
export function applyPrefs(): void {
  const d = document.documentElement.dataset;
  d.theme = prefs.theme === 'auto' ? (dark?.matches ? 'dark' : 'light') : prefs.theme;
  d.bg = prefs.bg;
  d.text = prefs.text;
  d.motion = prefs.motion ? 'on' : 'off';
}
dark?.addEventListener('change', applyPrefs);

export function vibrate(ms = 200): void {
  if (prefs.vibration) navigator.vibrate?.(ms);
}
