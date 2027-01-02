import { dice, movePawn } from '../../ui/board';
import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, playerOf, type GameDef, type GameView } from '../common';

const TURN = 20_000;
const AWAY = 1200;
const COLORS = ['🔴', '🔵', '🟢', '🟡'];
/** Pozycja pionka: -1 baza, 0–39 pola trasy od własnego startu, 40–43 domek. */
export const HOME = 40;

export const square = (seat: number, pos: number): number => (seat * 10 + pos) % 40;

export function canMove(pawns: number[], i: number, die: number): number | null {
  const from = pawns[i];
  const to = from < 0 ? (die === 6 ? 0 : null) : from + die;
  if (to === null || to > HOME + 3 || pawns.includes(to)) return null;
  return to;
}

interface Pub {
  stage: 'preload' | 'playing' | 'scoreboard';
  seats: { id: string; seat: number; pawns: number[] }[];
  turn: string;
  die: number | null;
  /** Ostatni wynik i numer rzutu — żeby kostka była widoczna także, gdy ruch od razu przechodzi dalej. */
  last: number | null;
  rolls: number;
  movable: number[];
  log: string;
}

export class Chinczyk extends BasePlugin<Pub, null> {
  id = 'chinczyk' as const;
  private seats: Pub['seats'] = [];
  private turnNo = 0;
  private die: number | null = null;
  private tries = 0;
  private last: number | null = null;
  private rolls = 0;
  private log = '';
  private roll: () => number;

  constructor(roll: () => number = () => 1 + Math.floor(Math.random() * 6)) {
    super();
    this.roll = roll;
  }

  protected setup(): void {
    // Dwóch graczy siada naprzeciwko siebie.
    const places = this.ids.length === 2 ? [0, 2] : [0, 1, 2, 3];
    this.seats = this.ids.slice(0, 4).map((id, i) => ({ id, seat: places[i], pawns: [-1, -1, -1, -1] }));
    this.roundNo = 1;
    this.startTurn(0);
  }

  private get cur() {
    return this.seats[this.turnNo];
  }

  private startTurn(n: number): void {
    this.turnNo = n % this.seats.length;
    this.die = null;
    // Trzy rzuty, gdy żaden pionek nie może się ruszyć bez szóstki.
    const p = this.cur.pawns;
    const stuck = p.every((x) => x < 0 || (x >= HOME && p.every((y) => y <= x || y < HOME) && x + p.filter((y) => y > x).length >= HOME + 3));
    this.tries = stuck ? 3 : 1;
    this.wait();
  }

  private wait(): void {
    this.setPhase('playing', this.away.has(this.cur.id) ? AWAY : TURN);
  }

  private movable(): number[] {
    return this.die === null ? [] : [0, 1, 2, 3].filter((i) => canMove(this.cur.pawns, i, this.die!) !== null);
  }

  private doRoll(): void {
    this.die = this.roll();
    this.last = this.die;
    this.rolls++;
    this.tries--;
    this.log = `${COLORS[this.cur.seat]} wyrzucono ${this.die}`;
    if (this.movable().length) return this.wait();
    if (this.tries > 0 && this.die !== 6) {
      this.die = null;
      return this.wait();
    }
    if (this.die === 6) return this.again();
    this.startTurn(this.turnNo + 1);
  }

  private again(): void {
    this.die = null;
    this.tries = 1;
    this.wait();
  }

  private move(i: number): void {
    const me = this.cur;
    const to = canMove(me.pawns, i, this.die!)!;
    me.pawns[i] = to;
    if (to < HOME) {
      const at = square(me.seat, to);
      for (const other of this.seats) {
        if (other === me) continue;
        other.pawns = other.pawns.map((x) => {
          if (x < 0 || x >= HOME || square(other.seat, x) !== at) return x;
          this.log = `${COLORS[me.seat]} zbija ${COLORS[other.seat]}!`;
          return -1;
        });
      }
    }
    if (me.pawns.every((x) => x >= HOME)) {
      this.award(me.id, { wins: 1 });
      this.log = `${COLORS[me.seat]} wygrywa!`;
      return this.setPhase('scoreboard');
    }
    if (this.die === 6) this.again();
    else this.startTurn(this.turnNo + 1);
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing' || playerId !== this.cur.id) return false;
    if (action === 'roll' && this.die === null) this.doRoll();
    else if (action === 'move') {
      const i = Number((payload as { pawn?: unknown } | null)?.pawn);
      if (!this.movable().includes(i)) return false;
      this.move(i);
    } else return false;
    return true;
  }

  onTimerEnd(): void {
    if (this.die === null) this.doRoll();
    else this.move(this.movable()[0]);
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.phase === 'playing' && this.cur.id === playerId) this.wait();
  }

  getPublicView(): Pub {
    return { stage: this.phase as Pub['stage'], seats: this.seats, turn: this.cur.id, die: this.die, last: this.last, rolls: this.rolls, movable: this.movable(), log: this.log };
  }

  getPrivateView(): null {
    return null;
  }
}

// ===== plansza 11×11 =====
type XY = [number, number];
const TRACK: XY[] = [
  [0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [4, 0], [5, 0],
  [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [10, 5],
  [10, 6], [9, 6], [8, 6], [7, 6], [6, 6], [6, 7], [6, 8], [6, 9], [6, 10], [5, 10],
  [4, 10], [4, 9], [4, 8], [4, 7], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 5]
];
const HOMES: XY[][] = [
  [[1, 5], [2, 5], [3, 5], [4, 5]],
  [[5, 1], [5, 2], [5, 3], [5, 4]],
  [[9, 5], [8, 5], [7, 5], [6, 5]],
  [[5, 9], [5, 8], [5, 7], [5, 6]]
];
const BASES: XY[] = [[0, 0], [9, 0], [9, 9], [0, 9]];
const spot = (seat: number, pos: number, i: number): XY =>
  pos < 0 ? [BASES[seat][0] + (i % 2), BASES[seat][1] + (i >> 1)] : pos >= HOME ? HOMES[seat][pos - HOME] : TRACK[square(seat, pos)];

/** Kolejne pola, przez które pionek przeskakuje (bicie i wyjście z bazy to jeden skok). */
export function hops(seat: number, from: number, to: number, i: number): XY[] {
  if (from < 0 || to <= from) return [spot(seat, to, i)];
  return Array.from({ length: to - from }, (_, k) => spot(seat, from + k + 1, i));
}

function view(): GameView {
  const at = ([x, y]: XY) => `grid-column:${x + 1};grid-row:${y + 1}`;
  const cell = (xy: XY, cls: string, text = '') => h('i', { class: `ch-cell ${cls}`, style: at(xy) }, text);
  const layer = h('div', { class: 'pawns' });
  const board = h('div', { class: 'board-wrap ch-wrap' },
    h('div', { class: 'ch-board', 'aria-hidden': 'true' },
      [0, 1, 2, 3].map((s) => h('i', { class: `ch-base s${s}` })),
      h('i', { class: 'ch-center' }),
      TRACK.map((xy, n) => cell(xy, n % 10 === 0 ? `s${n / 10}` : '', n % 10 === 0 ? '➤' : '')),
      HOMES.flatMap((row, s) => row.map((xy) => cell(xy, `s${s}`))),
      BASES.flatMap((_, s) => [0, 1, 2, 3].map((i) => cell(spot(s, -1, i), 'base')))),
    layer);
  const cube = dice(1);
  const turn = h('div', { class: 'turn', role: 'status' });
  const actions = h('div', { class: 'stack' });
  const list = h('ul', { class: 'list' });
  const el = h('div', { class: 'table-game' }, board, h('div', { class: 'side-panel' }, turn, cube.el, actions, list));
  const pawns = new Map<string, { el: HTMLButtonElement; pos: number }>();
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const mine = pub.turn === ctx.me;
      for (const s of pub.seats) s.pawns.forEach((pos, i) => {
        let p = pawns.get(`${s.seat}-${i}`);
        if (!p) {
          p = { el: h('button', { type: 'button', class: `pawn p${s.seat}`, 'aria-label': `Pionek ${i + 1}`, onClick: () => ctx.action('move', { pawn: i }) }, String(i + 1)), pos };
          pawns.set(`${s.seat}-${i}`, p);
          layer.append(p.el);
        }
        movePawn(p.el, 11, spot(s.seat, pos, i), p.pos === pos ? [] : hops(s.seat, p.pos, pos, i));
        p.pos = pos;
        const on = mine && s.id === ctx.me && pub.movable.includes(i);
        p.el.classList.toggle('on', on);
        p.el.disabled = !on;
      });
      cube.show([pub.last], pub.rolls);
      keyed(turn, [pub.turn, pub.log, ctx.state.players.map((p) => p.nick)], () => [
        h('div', {}, mine ? h('strong', {}, 'Twój ruch!') : h('span', {}, 'Ruch: ', chip(playerOf(ctx.state, pub.turn)))),
        h('small', {}, pub.log || 'Szóstka wyprowadza pionek z bazy.')
      ]);
      turn.classList.toggle('mine', mine);
      keyed(actions, [mine, pub.die, pub.movable.length], () => [
        mine && pub.die === null
          ? h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('roll') }, 'Rzuć kostką')
          : mine && pub.movable.length ? h('p', { class: 'center' }, 'Wybierz podświetlony pionek.') : null
      ]);
      keyed(list, [pub.seats, ctx.state.players.map((p) => p.nick)], () => pub.seats.map((s) => h('li', {}, `${COLORS[s.seat]} `, chip(playerOf(ctx.state, s.id)), ` w domku: ${s.pawns.filter((x) => x >= HOME).length}/4`)));
    }
  };
}

export const chinczyk: GameDef = {
  id: 'chinczyk',
  name: 'Chińczyk',
  blurb: 'Rzucaj, zbijaj i doprowadź pionki do domku.',
  icon: '🎲',
  theme: 'g-ch',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: ['Szóstka wyprowadza pionek i daje kolejny rzut.', 'Gdy nie możesz się ruszyć bez szóstki, masz trzy rzuty.', 'Staniesz na cudzym pionku — wraca do bazy.', 'Do domku trzeba wejść bez przeskoczenia końca. Wygrywa pierwszy z czterema pionkami.'],
  minPlayers: 2,
  defaultRounds: 1,
  defaultCategories: [],
  load: async () => null,
  canStart: (ids) => (ids.length > 4 ? 'Chińczyk jest dla 2–4 graczy.' : null),
  create: () => new Chinczyk(),
  view
};
