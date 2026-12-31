import { play } from '../../core/sound';
import { chip, h, keyed } from '../../ui/dom';
import { art, BASKET_ART, FRUIT_ART } from '../../ui/art';
import { BasePlugin, nameOf, playerOf, shuffle, type GameDef, type GameView, type ViewContext } from '../common';

const TURN = 25_000;
const AWAY = 1500;
const HAND = 7;
export const NAMES = ['truskawki', 'jagody', 'kiwi', 'cytryny'];

/** color 0–3, 4 = dzika; v: 0–9, 'skip', 'rev', '+2', 'dump', 'wild', '+4', 'swap'. */
export interface Card {
  id: number;
  color: number;
  v: string;
}

export function deck(): Card[] {
  const out: Omit<Card, 'id'>[] = [];
  for (let color = 0; color < 4; color++) {
    out.push({ color, v: '0' }, { color, v: 'dump' });
    for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'rev', '+2']) out.push({ color, v }, { color, v });
  }
  for (let i = 0; i < 4; i++) out.push({ color: 4, v: 'wild' }, { color: 4, v: '+4' }, { color: 4, v: 'swap' });
  return out.map((c, id) => ({ ...c, id }));
}

/** `pending` > 0: ktoś zagrał dobieranie i można tylko przebić (+4 przebija +2 i +4). */
export function fits(c: Card, top: Card, color: number, pending = 0): boolean {
  if (pending) return c.v === '+4' || (c.v === '+2' && top.v === '+2');
  return c.color === 4 || c.color === color || c.v === top.v;
}

/** Ostatni ruch, żeby gracze zobaczyli animację. */
export interface Move {
  n: number;
  kind: 'deal' | 'play' | 'draw' | 'swap' | 'catch';
  by: string;
  count: number;
  to?: string;
}

interface Pub {
  stage: 'preload' | 'playing' | 'reveal' | 'scoreboard';
  seats: { id: string; count: number; called: boolean }[];
  turn: string;
  top: Card;
  color: number;
  dir: 1 | -1;
  pending: number;
  catchable: string | null;
  winner: string | null;
  move: Move;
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
  private pending = 0;
  private called = new Set<string>();
  private catchable: string | null = null;
  private winner: string | null = null;
  private move: Move = { n: 0, kind: 'deal', by: '', count: 0 };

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
    this.hands = new Map(this.order.map((id) => [id, this.pile.splice(0, HAND)]));
    // Na start odkrywamy zwykłą liczbę.
    this.used = this.pile.splice(this.pile.findIndex((c) => c.color < 4 && /^\d$/.test(c.v)), 1);
    this.color = this.used[0].color;
    this.turn = (round - 1) % this.order.length;
    this.dir = 1;
    this.drew = null;
    this.pending = 0;
    this.called.clear();
    this.catchable = this.winner = null;
    this.record('deal', this.cur, HAND);
    this.wait();
  }

  private get cur(): string {
    return this.order[this.turn];
  }
  private get top(): Card {
    return this.used[this.used.length - 1];
  }
  private record(kind: Move['kind'], by: string, count: number, to?: string): void {
    this.move = { n: this.move.n + 1, kind, by, count, to };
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
    return this.hands.get(id)!.filter((c) => (this.drew === null || c.id === this.drew) && fits(c, this.top, this.color, this.pending));
  }

  private play(card: Card, color: number, target: string): void {
    const id = this.cur;
    let hand = this.hands.get(id)!;
    hand.splice(hand.indexOf(card), 1);
    let thrown = 1;
    if (card.v === 'dump') {
      // Cały kolor leci pod spód stosu, bez efektów pojedynczych kart.
      const rest = hand.filter((c) => c.color !== card.color);
      thrown += hand.length - rest.length;
      this.used.unshift(...hand.filter((c) => c.color === card.color));
      this.hands.set(id, (hand = rest));
    }
    this.used.push(card);
    this.color = card.color === 4 ? color : card.color;
    this.record('play', id, thrown);
    if (!hand.length) {
      this.winner = id;
      this.catchable = null;
      this.pending = 0;
      this.award(id, { wins: 1 });
      return this.setPhase('reveal', 7000);
    }
    let steps = 1;
    if (card.v === 'swap') {
      const theirs = this.hands.get(target)!;
      this.hands.set(target, hand);
      this.hands.set(id, (hand = theirs));
      this.called.delete(id);
      this.called.delete(target);
      this.record('swap', id, hand.length, target);
    }
    this.catchable = card.v !== 'swap' && hand.length === 1 && !this.called.has(id) ? id : null;
    if (card.v === 'rev') {
      this.dir = this.dir === 1 ? -1 : 1;
      if (this.order.length === 2) steps = 2;
    }
    if (card.v === 'skip') steps = 2;
    if (card.v === '+2' || card.v === '+4') this.pending += Number(card.v);
    this.advance(steps);
  }

  /** Bierzesz całe nazbierane dobieranie i tracisz kolejkę. */
  private surrender(): void {
    const n = this.pending;
    this.pending = 0;
    this.take(this.cur, n);
    this.record('draw', this.cur, n);
    this.advance();
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing' || !this.hands.has(playerId)) return false;
    const p = (payload ?? {}) as { id?: unknown; color?: unknown; target?: unknown };
    if (action === 'call') {
      if (this.hands.get(playerId)!.length > 2 || this.called.has(playerId)) return false;
      this.called.add(playerId);
      if (this.catchable === playerId) this.catchable = null;
      return true;
    }
    if (action === 'catch') {
      if (!this.catchable || this.catchable === playerId) return false;
      this.take(this.catchable, 2);
      this.record('catch', playerId, 2, this.catchable);
      this.catchable = null;
      return true;
    }
    if (playerId !== this.cur) return false;
    if (action === 'play') {
      const card = this.playable(playerId).find((c) => c.id === p.id);
      const color = Number(p.color);
      const target = String(p.target ?? '');
      if (!card || (card.color === 4 && ![0, 1, 2, 3].includes(color))) return false;
      // Zamiana rąk wymaga wskazania kogoś innego (chyba że to ostatnia karta).
      if (card.v === 'swap' && this.hands.get(playerId)!.length > 1 && (target === playerId || !this.hands.has(target))) return false;
      this.play(card, color, target);
    } else if (action === 'draw' && this.drew === null) {
      this.catchable = null;
      if (this.pending) this.surrender();
      else {
        const before = this.hands.get(playerId)!.length;
        this.take(playerId, 1);
        this.record('draw', playerId, 1);
        const got = this.hands.get(playerId)![before];
        if (got && fits(got, this.top, this.color)) {
          this.drew = got.id;
          this.wait();
        } else this.advance();
      }
    } else if (action === 'pass' && this.drew !== null) this.advance();
    else return false;
    return true;
  }

  onTimerEnd(): void {
    if (this.phase === 'reveal') return this.startRound(this.roundNo + 1);
    this.catchable = null;
    if (this.pending) return this.surrender();
    if (this.drew === null) {
      this.take(this.cur, 1);
      this.record('draw', this.cur, 1);
    }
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
      pending: this.pending,
      catchable: this.catchable,
      winner: this.winner,
      move: this.move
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

const SIGNS: Record<string, string> = {
  skip: '<circle cx="24" cy="24" r="15" stroke-width="6"/><path d="m14 34 20-20" stroke-width="6"/>',
  rev: '<path stroke-width="5" d="M10 20c2-10 18-12 26-3M36 8v10H26M38 28c-2 10-18 12-26 3M12 40V30h10"/>',
  dump: '<path fill="#fff" d="M14 6h20l-2 16H16Z"/><path stroke-width="5" d="M24 24v16m-8-7 8 9 8-9"/>',
  swap: '<path fill="#fff" d="M5 9h16v22H5Z"/><path fill="#ffd93d" d="M27 17h16v22H27Z"/><path stroke-width="4" d="M25 8c8-2 12 1 12 5m-4-2 4 3 3-5M23 40c-8 2-12-1-12-5m4 2-4-3-3 5"/>'
};
const LABEL: Record<string, string> = { skip: 'pomiń', rev: 'zwrot', dump: 'zrzut', swap: 'zamiana', wild: 'dowolny', '+2': '+2', '+4': '+4' };
export const cardName = (c: Card) => `${LABEL[c.v] ?? c.v}${c.color < 4 ? `, ${NAMES[c.color]}` : ''}`;

/** Wygląd karty: duży znak na środku, mały w rogu, nazwa przy kartach specjalnych. */
function face(c: Card): HTMLElement[] {
  const sign = SIGNS[c.v];
  const big = c.color === 4 && c.v === 'wild' ? art(BASKET_ART, 'zk-big') : sign ? art(sign, 'zk-big') : h('b', { class: 'zk-num' }, c.v);
  return [
    h('span', { class: 'zk-corner' }, /^(\d|\+\d)$/.test(c.v) ? c.v : '★', c.color < 4 ? art(FRUIT_ART[c.color], 'zk-mini') : null),
    big,
    h('span', { class: 'zk-foot' }, /^\d$/.test(c.v) ? art(FRUIT_ART[c.color], 'zk-fruit') : (LABEL[c.v] ?? c.v))
  ];
}
const cardClass = (c: Card) => `zk k${c.color}`;

function view(): GameView {
  const rivals = h('div', { class: 'zr-rivals' });
  const centre = h('div', { class: 'zr-centre' });
  const note = h('p', { class: 'zr-status', role: 'status' });
  const table = h('div', { class: 'zr-felt' }, rivals, centre, note);
  const hand = h('div', { class: 'zr-hand' });
  const actions = h('div', { class: 'wrap middle' });
  const picker = h('div', { class: 'zr-picker' });
  const el = h('div', { class: 'stack zr' }, table, picker, hand, actions);
  let ctx: ViewContext;
  let pub: Pub;
  let priv: Priv;
  let choosing: Card | null = null;
  let target = '';
  let seen = -1;
  let turnKey = '';

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Karta-duszek leci z punktu do punktu. */
  function fly(from: Element | null, to: Element | null, count: number): void {
    if (!from || !to || reduced() || !el.animate) return;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    for (let i = 0; i < Math.min(count, 6); i++) {
      const ghost = h('i', { class: 'zr-ghost', 'aria-hidden': 'true' });
      ghost.style.cssText = `left:${a.left + a.width / 2 - 24}px;top:${a.top + a.height / 2 - 34}px`;
      el.append(ghost);
      ghost.animate(
        [{ translate: '0 0', rotate: '0deg' }, { translate: `${b.left + b.width / 2 - a.left - a.width / 2}px ${b.top + b.height / 2 - a.top - a.height / 2}px`, rotate: '360deg' }],
        { duration: 450, delay: i * 90, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'both' }
      ).onfinish = () => ghost.remove();
    }
  }
  const seatEl = (id: string): Element | null => (id === ctx.me ? hand : rivals.querySelector(`[data-id="${CSS.escape(id)}"]`));
  function animate(move: Move): void {
    const deckEl = centre.querySelector('.zr-deck');
    const pileEl = centre.querySelector('.zr-top');
    if (move.kind === 'deal') for (const s of pub.seats) fly(deckEl, seatEl(s.id), 3);
    else if (move.kind === 'play') fly(seatEl(move.by), pileEl, move.count);
    else if (move.kind === 'draw') fly(deckEl, seatEl(move.by), move.count);
    else if (move.kind === 'catch') fly(deckEl, seatEl(move.to!), move.count);
    else {
      fly(seatEl(move.by), seatEl(move.to!), 4);
      fly(seatEl(move.to!), seatEl(move.by), 4);
    }
  }

  function send(card: Card, color?: number): void {
    ctx.action('play', { id: card.id, color, target });
    choosing = null;
    target = '';
    render();
  }
  function pick(card: Card): void {
    if (card.color !== 4) return send(card);
    choosing = card;
    target = '';
    render();
  }

  function render(): void {
    const nicks = ctx.state.players.map((p) => p.nick);
    const mine = pub.turn === ctx.me && !pub.winner;
    const at = pub.seats.findIndex((s) => s.id === ctx.me);
    const others = [...pub.seats.slice(at + 1), ...pub.seats.slice(0, at + 1)].filter((s) => s.id !== ctx.me);
    const me = pub.seats[at];
    const draw = mine && !priv.drew;

    keyed(rivals, [pub.seats, pub.turn, nicks], () => others.map((s) =>
      h('div', { class: `zr-rival${s.id === pub.turn ? ' now' : ''}`, 'data-id': s.id },
        chip(playerOf(ctx.state, s.id)),
        h('span', { class: 'zr-count' }, h('i', { 'aria-hidden': 'true' }), `${s.count}`),
        s.called ? h('small', {}, 'ostatnia!') : null)));

    keyed(centre, [pub.top.id, pub.color, pub.dir, pub.pending, draw], () => [
      h('button', { type: 'button', class: 'zr-deck', disabled: !draw, 'aria-label': pub.pending ? `Dobierz ${pub.pending} kart` : 'Dobierz kartę z talii', onClick: () => ctx.action('draw') },
        art(BASKET_ART, 'zk-big'), h('span', {}, pub.pending ? `+${pub.pending}` : 'talia')),
      h('div', { class: `zr-top ${cardClass(pub.top)}`, role: 'img', 'aria-label': `Na stosie: ${cardName(pub.top)}` }, face(pub.top)),
      h('div', { class: `zr-suit k${pub.color}` }, art(FRUIT_ART[pub.color], 'zk-fruit'), h('strong', {}, NAMES[pub.color]), h('span', { 'aria-label': pub.dir === 1 ? 'kolejka w prawo' : 'kolejka w lewo' }, pub.dir === 1 ? '↻' : '↺'))
    ]);

    const m = pub.move;
    const who = (id: string) => (id === ctx.me ? 'Ty' : nameOf(ctx.state, id));
    note.textContent = pub.winner ? `🏆 Wygrywa: ${who(pub.winner)}`
      : mine && pub.pending ? `Przebij albo weź ${pub.pending} kart!`
      : mine ? 'Twój ruch!'
      : m.kind === 'swap' ? `${who(m.by)}: zamiana rąk z ${who(m.to!)}`
      : m.kind === 'catch' ? `${who(m.to!)} bez „ostatniej”: +2`
      : m.kind === 'draw' && m.count > 1 ? `${who(m.by)} dobiera ${m.count}`
      : `Ruch: ${who(pub.turn)}`;
    note.classList.toggle('mine', mine);
    table.dataset.color = String(pub.color);

    keyed(hand, [priv.hand, priv.playable], () => priv.hand.map((c, i) => h('button', {
      type: 'button', class: `${cardClass(c)}${priv.playable.includes(c.id) ? ' can' : ''}`, 'aria-label': cardName(c),
      // Nie `disabled`: zablokowane karty też mają przewijać rękę palcem.
      'aria-disabled': String(!priv.playable.includes(c.id)),
      style: `--r:${(i - (priv.hand.length - 1) / 2) * Math.min(4, 36 / priv.hand.length)}`,
      onClick: () => priv.playable.includes(c.id) && pick(c)
    }, face(c))));
    hand.style.setProperty('--n', String(priv.hand.length));

    const needTarget = choosing?.v === 'swap' && priv.hand.length > 1;
    keyed(picker, [choosing?.id, target, nicks], () => !choosing ? [] : [
      h('div', { class: 'card stack center' },
        needTarget ? [h('strong', {}, 'Z kim zamieniasz karty?'), h('div', { class: 'wrap middle' }, others.map((s) =>
          h('button', { type: 'button', class: target === s.id ? 'selected' : '', onClick: () => { target = s.id; render(); } }, `${nameOf(ctx.state, s.id)} (${s.count})`)))] : null,
        h('strong', {}, 'Wybierz kolor'),
        h('div', { class: 'zr-colors' }, NAMES.map((name, color) => h('button', { type: 'button', class: `k${color}`, disabled: needTarget && !target, onClick: () => send(choosing!, color) }, art(FRUIT_ART[color], 'zk-fruit'), name))),
        h('button', { type: 'button', class: 'small', onClick: () => { choosing = null; render(); } }, 'Anuluj'))
    ]);

    keyed(actions, [mine, priv.drew, pub.pending, me?.count, me?.called, pub.catchable, Boolean(pub.winner)], () => pub.winner ? [] : [
      mine ? (priv.drew
        ? h('button', { type: 'button', onClick: () => ctx.action('pass') }, 'Pomijam')
        : h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('draw') }, pub.pending ? `Biorę ${pub.pending} kart` : 'Dobieram kartę')) : null,
      me && me.count <= 2 && !me.called ? h('button', { type: 'button', class: 'zr-shout', onClick: () => ctx.action('call') }, '📣 Ostatnia!') : null,
      me && pub.catchable && pub.catchable !== ctx.me ? h('button', { type: 'button', class: 'zr-shout', onClick: () => ctx.action('catch') }, '🫵 Złapany!') : null
    ]);
  }

  return {
    el,
    update(next) {
      ctx = next;
      pub = ctx.state.gamePublic as Pub;
      priv = ctx.priv as Priv;
      const key = `${pub.turn}:${pub.top.id}`;
      if (key !== turnKey) choosing = null;
      turnKey = key;
      render();
      if (seen !== pub.move.n) {
        if (seen >= 0) {
          play(pub.move.kind === 'swap' || pub.move.kind === 'catch' ? 'bad' : 'card');
          if (pub.turn === ctx.me && !pub.winner) window.setTimeout(() => play('turn'), 180);
        }
        // Po odświeżeniu strony nie odtwarzamy starego ruchu.
        if (seen >= 0 || pub.move.kind === 'deal') requestAnimationFrame(() => animate(pub.move));
        seen = pub.move.n;
      }
    }
  };
}

export const zrzutka: GameDef = {
  id: 'zrzutka',
  name: 'Zrzutka',
  blurb: 'Owocowe karty: przebijaj, zamieniaj ręce i pozbądź się swoich.',
  icon: '🍓',
  theme: 'g-zr',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: [
    'Dołóż kartę w tym samym kolorze (owocu) albo z tym samym znakiem. Nie możesz — dobierz.',
    'Dobieranie się przebija: na +2 możesz rzucić +2 lub +4, na +4 tylko +4. Kto nie przebije, bierze wszystko.',
    'Zrzut: pozbywasz się od razu wszystkich kart w tym kolorze. Zamiana: oddajesz swoją rękę wybranej osobie i bierzesz jej.',
    'Pomiń zabiera kolejkę, zwrot zmienia kierunek. Karty z koszykiem lub gwiazdką zagrasz zawsze i wybierasz kolor.',
    'Przy dwóch ostatnich kartach naciśnij „Ostatnia!”, bo inni mogą cię złapać (+2).'
  ],
  minPlayers: 2,
  defaultRounds: 3,
  defaultCategories: [],
  load: async () => null,
  canStart: (ids) => (ids.length > 10 ? 'Zrzutka jest dla 2–10 graczy.' : null),
  create: () => new Zrzutka(),
  view
};
