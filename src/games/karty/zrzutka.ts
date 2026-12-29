import '../../styles/plansze.css';
import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, playerOf, shuffle, type GameDef, type GameView } from '../common';

const TURN = 25_000;
const AWAY = 1500;
const FRUIT = ['🍓', '🫐', '🥝', '🍋'];
const NAMES = ['truskawki', 'jagody', 'kiwi', 'cytryny'];

/** color 0–3, 4 = dzika; v: 0–9, 'skip', 'rev', '+2', 'wild', '+4'. */
export interface Card {
  id: number;
  color: number;
  v: string;
}

export function deck(): Card[] {
  const out: Omit<Card, 'id'>[] = [];
  for (let color = 0; color < 4; color++) {
    out.push({ color, v: '0' });
    for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'rev', '+2']) out.push({ color, v }, { color, v });
  }
  for (let i = 0; i < 4; i++) out.push({ color: 4, v: 'wild' }, { color: 4, v: '+4' });
  return out.map((c, id) => ({ ...c, id }));
}

export const fits = (c: Card, top: Card, color: number): boolean => c.color === 4 || c.color === color || c.v === top.v;

interface Pub {
  stage: 'preload' | 'playing' | 'reveal' | 'scoreboard';
  seats: { id: string; count: number; called: boolean }[];
  turn: string;
  top: Card;
  color: number;
  dir: 1 | -1;
  catchable: string | null;
  winner: string | null;
  log: string;
}
interface Priv {
  hand: Card[];
  playable: number[];
  drew: boolean;
}

export class Zrzutka extends BasePlugin<Pub, Priv> {
  id = 'zrzutka' as const;
  private hands = new Map<string, Card[]>();
  private order: string[] = [];
  private pile: Card[] = [];
  private used: Card[] = [];
  private turn = 0;
  private dir: 1 | -1 = 1;
  private color = 0;
  private drew: number | null = null;
  private called = new Set<string>();
  private catchable: string | null = null;
  private winner: string | null = null;
  private log = '';

  protected setup(): void {
    this.startRound(1);
  }

  private startRound(round: number): void {
    if (round > this.rounds) return this.setPhase('scoreboard');
    this.admit();
    this.roundNo = round;
    this.order = this.present().slice(0, 10);
    if (this.order.length < 2) return this.setPhase('scoreboard');
    this.pile = shuffle(deck());
    this.hands = new Map(this.order.map((id) => [id, this.pile.splice(0, 7)]));
    // Na start odkrywamy zwykłą liczbę.
    const first = this.pile.findIndex((c) => c.color < 4 && /^\d$/.test(c.v));
    this.used = this.pile.splice(first, 1);
    this.color = this.used[0].color;
    this.turn = (round - 1) % this.order.length;
    this.dir = 1;
    this.drew = null;
    this.called.clear();
    this.catchable = this.winner = null;
    this.log = '';
    this.wait();
  }

  private get cur(): string {
    return this.order[this.turn];
  }
  private get top(): Card {
    return this.used[this.used.length - 1];
  }

  private wait(): void {
    this.setPhase('playing', this.away.has(this.cur) ? AWAY : TURN);
  }

  private take(id: string, n: number): void {
    for (let i = 0; i < n; i++) {
      if (!this.pile.length) this.pile = shuffle(this.used.splice(0, this.used.length - 1));
      const c = this.pile.pop();
      if (c) this.hands.get(id)!.push(c);
    }
    this.called.delete(id);
  }

  private advance(steps = 1): void {
    const n = this.order.length;
    this.turn = (((this.turn + this.dir * steps) % n) + n) % n;
    this.drew = null;
    this.wait();
  }

  private playable(id: string): Card[] {
    if (id !== this.cur || this.phase !== 'playing') return [];
    return this.hands.get(id)!.filter((c) => (this.drew === null || c.id === this.drew) && fits(c, this.top, this.color));
  }

  private play(card: Card, color: number): void {
    const id = this.cur;
    const hand = this.hands.get(id)!;
    hand.splice(hand.indexOf(card), 1);
    this.used.push(card);
    this.color = card.color === 4 ? color : card.color;
    this.catchable = hand.length === 1 && !this.called.has(id) ? id : null;
    if (!hand.length) {
      this.winner = id;
      this.award(id, { wins: 1 });
      return this.setPhase('reveal', 7000);
    }
    const n = this.order.length;
    const next = this.order[(((this.turn + this.dir) % n) + n) % n];
    let steps = 1;
    if (card.v === 'rev') {
      this.dir = this.dir === 1 ? -1 : 1;
      if (n === 2) steps = 2;
    }
    if (card.v === 'skip') steps = 2;
    if (card.v === '+2' || card.v === '+4') {
      this.take(next, Number(card.v));
      steps = 2;
    }
    this.advance(steps);
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing' || !this.hands.has(playerId)) return false;
    const p = (payload ?? {}) as { id?: unknown; color?: unknown };
    if (action === 'call') {
      if (this.hands.get(playerId)!.length > 2 || this.called.has(playerId)) return false;
      this.called.add(playerId);
      if (this.catchable === playerId) this.catchable = null;
      return true;
    }
    if (action === 'catch') {
      if (!this.catchable || this.catchable === playerId) return false;
      this.take(this.catchable, 2);
      this.log = 'Złapany! +2 karty za brak „ostatniej”.';
      this.catchable = null;
      return true;
    }
    if (playerId !== this.cur) return false;
    if (action === 'play') {
      const card = this.playable(playerId).find((c) => c.id === p.id);
      const color = Number(p.color);
      if (!card || (card.color === 4 && ![0, 1, 2, 3].includes(color))) return false;
      this.log = '';
      this.play(card, color);
    } else if (action === 'draw' && this.drew === null) {
      this.catchable = null;
      const before = this.hands.get(playerId)!.length;
      this.take(playerId, 1);
      const got = this.hands.get(playerId)![before];
      if (got && fits(got, this.top, this.color)) {
        this.drew = got.id;
        this.wait();
      } else this.advance();
    } else if (action === 'pass' && this.drew !== null) this.advance();
    else return false;
    return true;
  }

  onTimerEnd(): void {
    if (this.phase === 'reveal') return this.startRound(this.roundNo + 1);
    if (this.drew === null) this.take(this.cur, 1);
    this.catchable = null;
    this.advance();
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.phase === 'playing' && this.cur === playerId) this.wait();
  }

  getPublicView(): Pub {
    return {
      stage: this.phase as Pub['stage'],
      seats: this.order.map((id) => ({ id, count: this.hands.get(id)!.length, called: this.called.has(id) })),
      turn: this.cur,
      top: this.top,
      color: this.color,
      dir: this.dir,
      catchable: this.catchable,
      winner: this.winner,
      log: this.log
    };
  }

  getPrivateView(playerId: string): Priv {
    return {
      hand: [...(this.hands.get(playerId) ?? [])].sort((a, b) => a.color - b.color || a.v.localeCompare(b.v)),
      playable: this.playable(playerId).map((c) => c.id),
      drew: this.drew !== null && playerId === this.cur
    };
  }
}

const LABEL: Record<string, string> = { skip: '⊘', rev: '⇄', wild: '★', '+2': '+2', '+4': '+4' };
const face = (c: Card) => [h('b', {}, LABEL[c.v] ?? c.v), h('span', {}, c.color < 4 ? FRUIT[c.color] : '🧺')];

function view(): GameView {
  const el = h('div', { class: 'stack' });
  let choosing: number | null = null;
  let key = '';
  let shown: number | null = null;
  const corners = (c: Parameters<typeof face>[0]) => h('span', {}, h('small', {}, face(c)), face(c), h('small', {}, face(c)));
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const priv = ctx.priv as Priv;
      const render = () =>
        keyed(el, [pub, priv, choosing, ctx.state.players.map((p) => p.nick)], () => {
          const mine = pub.turn === ctx.me;
          const me = pub.seats.find((s) => s.id === ctx.me);
          // Rywale siedzą w kolejności gry, licząc od ciebie.
          const at = pub.seats.findIndex((s) => s.id === ctx.me);
          const rivals = [...pub.seats.slice(at + 1), ...pub.seats.slice(0, at + 1)].filter((s) => s.id !== ctx.me);
          const fresh = pub.top.id !== shown;
          shown = pub.top.id;
          const draw = mine && !pub.winner && !priv.drew;
          return [
            h('div', { class: 'zr-table' },
              h('div', { class: 'rivals' }, rivals.map((s) => h('div', { class: `rival${s.id === pub.turn ? ' now' : ''}` },
                h('div', { class: 'backs', 'aria-hidden': 'true' }, Array.from({ length: Math.min(s.count, 7) }, (_, i) => h('i', { style: `--i:${i - (Math.min(s.count, 7) - 1) / 2}` }))),
                chip(playerOf(ctx.state, s.id)),
                h('small', {}, `kart: ${s.count}${s.called ? ', ostatnia!' : ''}`)))),
              h('div', { class: `piles z${pub.color}` },
                h('button', { type: 'button', class: 'zcard big-card back', disabled: !draw, 'aria-label': 'Dobierz kartę z talii', onClick: () => ctx.action('draw') }, '🧺'),
                h('div', { class: `zcard big-card z${pub.top.color}${fresh ? ' landed' : ''}`, 'aria-label': 'Karta na stosie' }, corners(pub.top))),
              h('p', { class: 'zr-note' }, `Kolor: ${FRUIT[pub.color]} ${NAMES[pub.color]} ${pub.dir === 1 ? '↻' : '↺'}`),
              h('p', { class: 'zr-note', role: 'status' }, pub.winner ? ['🏆 ', chip(playerOf(ctx.state, pub.winner))] : mine ? 'Twój ruch!' : pub.log || '')),
            choosing !== null && h('div', { class: 'card stack center' }, h('div', {}, 'Wybierz kolor'), h('div', { class: 'wrap middle' },
              FRUIT.map((f, color) => h('button', { type: 'button', 'aria-label': NAMES[color], onClick: () => { ctx.action('play', { id: choosing, color }); choosing = null; render(); } }, `${f} ${NAMES[color]}`)))),
            h('div', { class: 'zhand' }, priv.hand.map((c) => h('button', { type: 'button', class: `zcard z${c.color}`, disabled: !priv.playable.includes(c.id), onClick: () => {
              if (c.color === 4) { choosing = c.id; render(); } else ctx.action('play', { id: c.id });
            } }, corners(c)))),
            h('div', { class: 'wrap middle' },
              mine && !pub.winner && (priv.drew
                ? h('button', { type: 'button', onClick: () => ctx.action('pass') }, 'Pomijam')
                : h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('draw') }, 'Dobieram kartę')),
              me && !pub.winner && me.count <= 2 && !me.called && h('button', { type: 'button', onClick: () => ctx.action('call') }, '📣 Ostatnia!'),
              me && pub.catchable && pub.catchable !== ctx.me && h('button', { type: 'button', onClick: () => ctx.action('catch') }, '🫵 Złapany!'))
          ];
        });
      if (key !== `${pub.turn}:${pub.top.id}`) choosing = null;
      key = `${pub.turn}:${pub.top.id}`;
      render();
    }
  };
}

export const zrzutka: GameDef = {
  id: 'zrzutka',
  name: 'Zrzutka',
  blurb: 'Owocowe karty: pozbądź się swoich przed innymi.',
  icon: '🍓',
  theme: 'g-zr',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: ['Dołóż kartę w tym samym kolorze (owocu) albo z tym samym znakiem. Nie możesz — dobierz.', '⊘ pomija kolejkę, ⇄ zmienia kierunek, +2 i +4 każą dobrać następnemu i tracisz ruch — nie da się ich przebić.', 'Kartę 🧺 możesz zagrać zawsze i wybrać kolor.', 'Przy dwóch ostatnich kartach naciśnij „Ostatnia!”, bo inni mogą cię złapać (+2).'],
  minPlayers: 2,
  defaultRounds: 3,
  defaultCategories: [],
  load: async () => null,
  canStart: (ids) => (ids.length > 10 ? 'Zrzutka jest dla 2–10 graczy.' : null),
  create: () => new Zrzutka(),
  view
};
