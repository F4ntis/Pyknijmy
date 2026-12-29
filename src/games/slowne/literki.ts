import { chip, h, keyed } from '../../ui/dom';
import { loadPool } from './bomba';
import { BasePlugin, playerOf, points, shuffle, type GameDef, type GameView, type ViewContext } from '../common';

const TURN = 180_000;
const AWAY = 1500;
export const SIZE = 15;
const CENTER = 112;
/** litera: [liczba płytek, punkty]; „?” to blank. */
export const LETTERS: Record<string, [number, number]> = {
  a: [9, 1], i: [8, 1], e: [7, 1], o: [6, 1], n: [5, 1], z: [5, 1], r: [4, 1], s: [4, 1], w: [4, 1], y: [4, 2],
  c: [3, 2], d: [3, 2], k: [3, 2], l: [3, 2], m: [3, 2], p: [3, 2], t: [3, 2], b: [2, 3], g: [2, 3], h: [2, 3],
  j: [2, 3], 'ł': [2, 3], u: [2, 3], 'ą': [1, 5], 'ę': [1, 5], f: [1, 5], 'ó': [1, 5], 'ś': [1, 5], 'ż': [1, 5],
  'ć': [1, 6], 'ń': [1, 7], 'ź': [1, 9], '?': [2, 0]
};

/** Premie podane dla ćwiartki (r ≤ c ≤ 7), reszta przez odbicia. */
const BONUS: Record<string, '3W' | '2W' | '3L' | '2L'> = {
  '0,0': '3W', '0,7': '3W', '2,2': '2W', '3,3': '2W', '1,5': '2W', '7,7': '2W', '4,4': '3L', '1,1': '3L',
  '0,4': '2L', '2,7': '2L', '5,6': '2L', '3,6': '2L'
};
export function bonus(i: number): string {
  const fold = (n: number) => Math.min(n, SIZE - 1 - n);
  const [a, b] = [fold(Math.floor(i / SIZE)), fold(i % SIZE)].sort((x, y) => x - y);
  return BONUS[`${a},${b}`] ?? '';
}

export interface Cell {
  ch: string;
  blank: boolean;
}
export interface Placed extends Cell {
  i: number;
}
export type Judged = { score: number; words: string[] } | { error: string };

export function judge(board: (Cell | null)[], placed: Placed[], valid: (word: string) => boolean): Judged {
  if (!placed.length) return { error: 'Połóż przynajmniej jedną płytkę.' };
  const fresh = new Map(placed.map((p) => [p.i, p]));
  if (fresh.size !== placed.length || placed.some((p) => board[p.i] !== null)) return { error: 'To pole jest zajęte.' };
  const rows = new Set(placed.map((p) => Math.floor(p.i / SIZE)));
  const cols = new Set(placed.map((p) => p.i % SIZE));
  if (rows.size > 1 && cols.size > 1) return { error: 'Płytki muszą leżeć w jednej linii.' };
  const at = (i: number): Cell | null => fresh.get(i) ?? board[i];
  const empty = board.every((c) => !c);
  if (empty && (!fresh.has(CENTER) || placed.length < 2)) return { error: 'Pierwsze słowo musi przechodzić przez środek.' };

  /** Ciąg płytek przez pole `i` w kierunku `step` (1 = poziomo, SIZE = pionowo). */
  const run = (i: number, step: number): number[] => {
    const inside = (j: number) => j >= 0 && j < SIZE * SIZE && (step === SIZE || Math.floor(j / SIZE) === Math.floor(i / SIZE));
    let start = i;
    while (inside(start - step) && at(start - step)) start -= step;
    const out: number[] = [];
    for (let j = start; inside(j) && at(j); j += step) out.push(j);
    return out;
  };
  const first = Math.min(...placed.map((p) => p.i));
  const main = rows.size === 1 && (placed.length > 1 || run(first, 1).length > 1) ? 1 : SIZE;
  const line = run(first, main);
  if (placed.some((p) => !line.includes(p.i))) return { error: 'Między płytkami nie może być dziury.' };

  const words = [line, ...placed.map((p) => run(p.i, main === 1 ? SIZE : 1))].filter((w) => w.length > 1);
  if (!words.length) return { error: 'Słowo musi mieć co najmniej dwie litery.' };
  if (!empty && !words.some((w) => w.some((i) => board[i]))) return { error: 'Słowo musi łączyć się z tym, co już leży.' };
  let score = placed.length === 7 ? 50 : 0;
  const texts: string[] = [];
  for (const w of words) {
    const text = w.map((i) => at(i)!.ch).join('');
    if (!valid(text)) return { error: `Nie ma takiego słowa: ${text.toUpperCase()}` };
    let sum = 0;
    let mult = 1;
    for (const i of w) {
      const b = fresh.has(i) ? bonus(i) : '';
      sum += (at(i)!.blank ? 0 : LETTERS[at(i)!.ch][1]) * (b === '2L' ? 2 : b === '3L' ? 3 : 1);
      mult *= b === '2W' ? 2 : b === '3W' ? 3 : 1;
    }
    score += sum * mult;
    texts.push(text);
  }
  return { score, words: texts };
}

interface Pub {
  stage: 'preload' | 'playing' | 'scoreboard';
  board: (Cell | null)[];
  turn: string;
  seats: { id: string; score: number; tiles: number }[];
  bag: number;
  log: string;
}
interface Priv {
  rack: string[];
  error: string;
}

export class Literki extends BasePlugin<Pub, Priv> {
  id = 'literki' as const;
  private board: (Cell | null)[] = Array(SIZE * SIZE).fill(null);
  private bag: string[] = [];
  private racks = new Map<string, string[]>();
  private score = new Map<string, number>();
  private order: string[] = [];
  private turn = 0;
  private passes = 0;
  private log = '';
  private errors = new Map<string, string>();
  private valid!: (word: string) => boolean;

  protected setup(pool: unknown): void {
    this.valid = pool as (word: string) => boolean;
    this.bag = shuffle(Object.entries(LETTERS).flatMap(([ch, [n]]) => Array<string>(n).fill(ch)));
    this.order = this.ids.slice(0, 4);
    for (const id of this.order) {
      this.racks.set(id, this.bag.splice(0, 7));
      this.score.set(id, 0);
    }
    this.roundNo = 1;
    this.wait();
  }

  private get cur(): string {
    return this.order[this.turn];
  }
  private wait(): void {
    this.setPhase('playing', this.away.has(this.cur) ? AWAY : TURN);
  }
  private add(id: string, n: number): void {
    this.score.set(id, this.score.get(id)! + n);
    this.award(id, { points: n });
  }
  private next(): void {
    this.errors.clear();
    // Dwie kolejki pasów u wszystkich kończą grę.
    if (this.passes >= this.order.length * 2) return this.finish();
    this.turn = (this.turn + 1) % this.order.length;
    this.wait();
  }
  private finish(): void {
    for (const id of this.order) this.add(id, -this.racks.get(id)!.reduce((s, ch) => s + LETTERS[ch][1], 0));
    this.setPhase('scoreboard');
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing' || playerId !== this.cur) return false;
    const rack = this.racks.get(playerId)!;
    const p = (payload ?? {}) as { tiles?: unknown; idx?: unknown };
    if (action === 'pass') {
      this.passes++;
      this.log = 'Pas.';
    } else if (action === 'swap') {
      const idx = Array.isArray(p.idx) ? [...new Set(p.idx.map(Number))].filter((i) => i >= 0 && i < rack.length && Number.isInteger(i)) : [];
      if (!idx.length || idx.length > this.bag.length) {
        this.errors.set(playerId, 'W worku jest za mało płytek na wymianę.');
        return true;
      }
      const out = idx.sort((a, b) => b - a).map((i) => rack.splice(i, 1)[0]);
      rack.push(...this.bag.splice(0, out.length));
      this.bag = shuffle([...this.bag, ...out]);
      this.passes = 0;
      this.log = `Wymiana płytek (${out.length}).`;
    } else if (action === 'play' && Array.isArray(p.tiles) && p.tiles.length <= 7) {
      const left = [...rack];
      const placed: Placed[] = [];
      for (const t of p.tiles as { i?: unknown; ch?: unknown; blank?: unknown }[]) {
        const i = Number(t?.i);
        const ch = String(t?.ch);
        const blank = !!t?.blank;
        const have = left.indexOf(blank ? '?' : ch);
        if (!Number.isInteger(i) || i < 0 || i >= SIZE * SIZE || !LETTERS[ch] || ch === '?' || have < 0) return false;
        left.splice(have, 1);
        placed.push({ i, ch, blank });
      }
      const result = judge(this.board, placed, this.valid);
      if ('error' in result) {
        this.errors.set(playerId, result.error);
        return true;
      }
      for (const t of placed) this.board[t.i] = { ch: t.ch, blank: t.blank };
      this.add(playerId, result.score);
      rack.splice(0, rack.length, ...left, ...this.bag.splice(0, placed.length));
      this.passes = 0;
      this.log = `${result.words.join(', ').toUpperCase()} +${result.score}`;
      if (!rack.length) {
        this.finish();
        return true;
      }
    } else return false;
    this.next();
    return true;
  }

  onTimerEnd(): void {
    this.passes++;
    this.log = 'Czas minął — pas.';
    this.next();
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.phase === 'playing' && this.cur === playerId) this.wait();
  }

  getPublicView(): Pub {
    return {
      stage: this.phase as Pub['stage'],
      board: this.board,
      turn: this.cur,
      seats: this.order.map((id) => ({ id, score: this.score.get(id)!, tiles: this.racks.get(id)!.length })),
      bag: this.bag.length,
      log: this.log
    };
  }

  getPrivateView(playerId: string): Priv {
    return { rack: this.racks.get(playerId) ?? [], error: this.errors.get(playerId) ?? '' };
  }
}

function view(): GameView {
  const el = h('div', { class: 'stack' });
  let ctx: ViewContext;
  /** Płytki położone, ale jeszcze niezatwierdzone: indeks na stojaku → pole. */
  let pending = new Map<number, Placed>();
  let selected: number | null = null;
  let swapping: Set<number> | null = null;
  let key = '';

  function render(): void {
    const pub = ctx.state.gamePublic as Pub;
    const priv = ctx.priv as Priv;
    const mine = pub.turn === ctx.me;
    keyed(el, [pub, priv, [...pending], selected, swapping && [...swapping], ctx.state.players.map((p) => p.nick)], () => {
      const byCell = new Map([...pending].map(([r, t]) => [t.i, { r, t }]));
      const tap = (i: number) => {
        const own = byCell.get(i);
        if (own) pending.delete(own.r);
        else if (selected !== null && mine) {
          let ch = priv.rack[selected];
          const blank = ch === '?';
          if (blank) ch = (prompt('Jaką literę zastępuje blank?') ?? '').trim().toLowerCase();
          if (!LETTERS[ch] || ch === '?') return;
          pending.set(selected, { i, ch, blank });
          selected = null;
        }
        render();
      };
      const pick = (r: number) => {
        if (swapping) swapping.has(r) ? swapping.delete(r) : swapping.add(r);
        else selected = selected === r ? null : r;
        render();
      };
      return [
        h('div', { class: 'wrap middle' }, pub.seats.map((s) => h('div', { class: `card center${s.id === pub.turn ? ' selected' : ''}` }, chip(playerOf(ctx.state, s.id)), h('div', {}, `${s.score} pkt · ${s.tiles} płytek`)))),
        h('div', { class: 'lit-board' }, pub.board.map((cell, i) => {
          const own = byCell.get(i)?.t;
          const t = cell ?? own;
          const b = bonus(i);
          return h('button', { type: 'button', class: `lit${b ? ` b${b}` : ''}${t ? ' full' : ''}${own ? ' own' : ''}`, disabled: !!cell, 'aria-label': `Pole ${i + 1}`, onClick: () => tap(i) },
            t ? t.ch.toUpperCase() : i === CENTER ? '★' : b, t && !t.blank ? h('sub', {}, String(LETTERS[t.ch][1])) : null);
        })),
        h('p', { class: 'center', role: 'status' }, priv.error || pub.log || (mine ? 'Wybierz płytkę, potem pole.' : '')),
        h('div', { class: 'center' }, mine ? h('strong', {}, 'Twój ruch!') : h('span', {}, 'Ruch: ', chip(playerOf(ctx.state, pub.turn))), ` · w worku: ${pub.bag}`),
        h('div', { class: 'rack' }, priv.rack.map((ch, r) => h('button', { type: 'button', class: `lit full tile${selected === r || swapping?.has(r) ? ' own' : ''}`, disabled: pending.has(r), onClick: () => pick(r) },
          ch === '?' ? '␣' : ch.toUpperCase(), h('sub', {}, String(LETTERS[ch][1]))))),
        mine && h('div', { class: 'wrap middle' }, swapping
          ? [h('button', { type: 'button', class: 'primary', disabled: !swapping.size, onClick: () => { ctx.action('swap', { idx: [...swapping!] }); swapping = null; render(); } }, `Wymień (${swapping.size})`),
              h('button', { type: 'button', onClick: () => { swapping = null; render(); } }, 'Anuluj')]
          : [h('button', { type: 'button', class: 'primary', disabled: !pending.size, onClick: () => ctx.action('play', { tiles: [...pending.values()] }) }, 'Zatwierdź słowo'),
              h('button', { type: 'button', disabled: !pending.size, onClick: () => { pending.clear(); render(); } }, 'Cofnij'),
              h('button', { type: 'button', onClick: () => { swapping = new Set(); pending.clear(); selected = null; render(); } }, 'Wymiana'),
              h('button', { type: 'button', onClick: () => ctx.action('pass') }, 'Pas')])
      ];
    });
  }

  return {
    el,
    update(next) {
      ctx = next;
      const pub = ctx.state.gamePublic as Pub;
      const now = `${pub.turn}:${pub.board.filter(Boolean).length}:${(ctx.priv as Priv).rack.join('')}`;
      if (now !== key) {
        pending = new Map();
        selected = null;
        swapping = null;
        key = now;
      }
      render();
    }
  };
}

export const literki: GameDef = {
  id: 'literki',
  name: 'Literki',
  blurb: 'Układaj słowa na planszy i zbieraj premie.',
  icon: '🔤',
  theme: 'g-lit',
  score: points,
  loadingText: 'Wczytuję słownik…',
  rules: ['Układaj słowa z siedmiu płytek w jednej linii; każde nowe słowo musi łączyć się z planszą.', 'Pierwsze słowo przechodzi przez środek. 2L/3L mnożą literę, 2W/3W całe słowo.', 'Wszystkie 7 płytek w jednym ruchu to +50. Blank zastępuje dowolną literę i jest wart 0.', 'Koniec, gdy skończą się płytki komuś przy pustym worku albo wszyscy dwa razy spasują. Słownik SJP.PL.'],
  minPlayers: 2,
  defaultRounds: 1,
  defaultCategories: [],
  load: async () => {
    const { dict } = await loadPool();
    return (word: string) => dict.find(word, false) !== null;
  },
  canStart: (ids) => (ids.length > 4 ? 'Literki są dla 2–4 graczy.' : null),
  create: () => new Literki(),
  view
};
