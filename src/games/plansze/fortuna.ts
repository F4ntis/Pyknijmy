import { play } from '../../core/sound';
import { dice } from '../../ui/board';
import { art } from '../../ui/art';
import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, nameOf, playerOf, type GameDef, type GameView, type ViewContext } from '../common';
import { GROUP_COLORS, GROUPS, SIZE, squareName, STATIONS, CHANCE, CORNER, JAIL, PARKING, GO_JAIL, THEMES, priceOf, type Theme } from './fortunaBoard';

export * from './fortunaBoard';

const TURN = 30_000;
const AUCTION_OPEN = 15_000;
const AUCTION_BID = 9_000;
const TRADE = 30_000;
const AWAY = 1200;
/** Czas jednego skoku pionka w ms. */
const STEP = 190;
const START_CASH = 1200;
const PASS = 200;
const FINE = 60;
const OFFERS = 3;

interface Seat {
  id: string;
  cash: number;
  pos: number;
  jail: number;
  out: boolean;
}
export interface Offer {
  from: string;
  to: string;
  give: number[];
  get: number[];
  giveCash: number;
  getCash: number;
}
interface Auction {
  i: number;
  bid: number;
  leader: string | null;
  passed: string[];
}
interface Pub {
  stage: 'preload' | 'playing' | 'scoreboard';
  theme: Theme;
  seats: Seat[];
  turn: string;
  step: 'roll' | 'buy' | 'auction' | 'trade';
  dice: [number, number] | null;
  rolls: number;
  owners: Record<number, string>;
  houses: Record<number, number>;
  /** `{id}` w tekście zastępuje się nickiem. */
  log: string[];
  lap: number;
  laps: number;
  buildable: number[];
  pot: number;
  auction: Auction | null;
  offer: Offer | null;
  offersLeft: number;
}

const groupOf = (i: number) => GROUPS.findIndex((g) => g.includes(i));
const houseCost = (i: number) => priceOf(i) / 2;
const baseRent = (price: number) => Math.round(price / 5);

export class Fortuna extends BasePlugin<Pub, null> {
  id = 'fortuna' as const;
  private seats: Seat[] = [];
  private turn = 0;
  private lap = 1;
  private step: Pub['step'] = 'roll';
  private dice: [number, number] | null = null;
  private doubles = 0;
  private rolls = 0;
  private owners = new Map<number, string>();
  private houses = new Map<number, number>();
  private log: string[] = [];
  private pot = 0;
  private auction: Auction | null = null;
  private offer: Offer | null = null;
  private offersLeft = OFFERS;
  private die: () => number;
  private card: () => number;

  constructor(die = () => 1 + Math.floor(Math.random() * 6), card = () => Math.floor(Math.random() * CARDS.length)) {
    super();
    this.die = die;
    this.card = card;
  }

  protected setup(): void {
    this.seats = this.ids.slice(0, 8).map((id) => ({ id, cash: START_CASH, pos: 0, jail: 0, out: false }));
    this.roundNo = 1;
    this.wait();
  }

  private get cur(): Seat {
    return this.seats[this.turn];
  }
  private seat(id: string): Seat | undefined {
    return this.seats.find((s) => s.id === id);
  }
  private wait(): void {
    this.setPhase('playing', this.away.has(this.cur.id) ? AWAY : TURN);
  }
  private say(text: string): void {
    this.log = [...this.log, text.replace('..', '.')].slice(-4);
  }
  private who(s: Seat): string {
    return `{${s.id}}`;
  }
  private name(i: number): string {
    return squareName(this.settings.fortunaTheme, i);
  }
  private owned(id: string): number[] {
    return [...this.owners].filter(([, o]) => o === id).map(([i]) => i);
  }
  private fullGroup(id: string, i: number): boolean {
    const g = groupOf(i);
    return g >= 0 && GROUPS[g].every((x) => this.owners.get(x) === id);
  }
  worth(s: Seat): number {
    return s.cash + this.owned(s.id).reduce((sum, i) => sum + priceOf(i) + (this.houses.get(i) ?? 0) * houseCost(i), 0);
  }

  rent(i: number): number {
    const owner = this.owners.get(i);
    if (!owner) return 0;
    if (STATIONS.includes(i)) return STATIONS.every((x) => this.owners.get(x) === owner) ? 150 : 50;
    const base = baseRent(priceOf(i));
    const level = this.houses.get(i) ?? 0;
    return level ? base * [0, 4, 9, 16][level] : this.fullGroup(owner, i) ? base * 2 : base;
  }

  /** Płatność z przymusową wyprzedażą. Bez odbiorcy pieniądze idą do puli na Parkingu. */
  private pay(s: Seat, amount: number, to?: Seat): void {
    s.cash -= amount;
    while (s.cash < 0) {
      const built = this.owned(s.id).find((i) => this.houses.get(i));
      if (built !== undefined) {
        this.houses.set(built, this.houses.get(built)! - 1);
        s.cash += houseCost(built) / 2;
        continue;
      }
      const sell = this.owned(s.id)[0];
      if (sell === undefined) break;
      this.owners.delete(sell);
      s.cash += priceOf(sell) / 2;
    }
    const paid = amount + Math.min(0, s.cash);
    if (to) to.cash += paid;
    else this.pot += paid;
    if (s.cash < 0) {
      s.cash = 0;
      s.out = true;
      for (const i of this.owned(s.id)) this.owners.delete(i);
      this.say(`${this.who(s)} bankrutuje.`);
    }
  }

  private jail(s: Seat): void {
    s.pos = JAIL;
    s.jail = 2;
    this.doubles = 0;
  }

  private moveBy(s: Seat, n: number): void {
    if (s.pos + n >= SIZE) s.cash += PASS;
    s.pos = (s.pos + n) % SIZE;
    this.land(s);
  }

  private land(s: Seat): void {
    const i = s.pos;
    if (i === GO_JAIL) {
      this.say(`${this.who(s)} trafia do aresztu.`);
      return this.jail(s);
    }
    if (i === PARKING && this.pot) {
      this.say(`${this.who(s)} zgarnia pulę: ${this.pot}.`);
      s.cash += this.pot;
      this.pot = 0;
      return;
    }
    if (CHANCE.includes(i)) {
      const [text, run] = CARDS[this.card()];
      this.say(`${this.who(s)}: ${text}`);
      return run(this.tools, s);
    }
    if (!priceOf(i)) return;
    const owner = this.seat(this.owners.get(i) ?? '');
    if (!owner) this.step = 'buy';
    else if (owner !== s) {
      const rent = this.rent(i);
      this.say(`${this.who(s)} płaci ${rent} dla ${this.who(owner)} (${this.name(i)}).`);
      this.pay(s, rent, owner);
    }
  }

  /** Narzędzia kart losu. */
  private tools = {
    gain: (s: Seat, n: number) => void (s.cash += n),
    fine: (s: Seat, n: number) => this.pay(s, n),
    jail: (s: Seat) => this.jail(s),
    start: (s: Seat) => void ((s.pos = 0), (s.cash += PASS)),
    collect: (s: Seat, n: number) => this.seats.filter((x) => x !== s && !x.out).forEach((x) => this.pay(x, n, s)),
    treat: (s: Seat, n: number) => this.seats.filter((x) => x !== s && !x.out).forEach((x) => s.out || this.pay(s, n, x)),
    houseTax: (s: Seat, n: number) => this.pay(s, n * this.owned(s.id).length)
  };

  private roll(): void {
    const s = this.cur;
    this.dice = [this.die(), this.die()];
    this.rolls++;
    const [a, b] = this.dice;
    const double = a === b;
    if (s.jail) {
      if (!double && --s.jail > 0) return this.endTurn();
      if (!double) this.pay(s, FINE);
      s.jail = 0;
      this.doubles = 0;
    } else {
      this.doubles = double ? this.doubles + 1 : 0;
      if (this.doubles === 3) {
        this.jail(s);
        this.say(`${this.who(s)}: trzy dublety, areszt.`);
        return this.endTurn();
      }
    }
    if (!s.out) this.moveBy(s, a + b);
    if (this.step === 'buy' && !s.out) return this.wait();
    this.after();
  }

  /** Dublet = jeszcze jeden rzut. */
  private after(): void {
    this.step = 'roll';
    if (this.doubles && !this.cur.out && !this.cur.jail && this.alive() > 1) return this.wait();
    this.endTurn();
  }

  private alive(): number {
    return this.seats.filter((s) => !s.out).length;
  }

  private endTurn(): void {
    this.step = 'roll';
    this.doubles = 0;
    this.offersLeft = OFFERS;
    if (this.alive() < 2) return this.finish();
    do {
      this.turn = (this.turn + 1) % this.seats.length;
      if (this.turn === 0) this.lap++;
    } while (this.cur.out);
    if (this.lap > this.rounds) return this.finish();
    this.wait();
  }

  private finish(): void {
    const best = this.seats.filter((s) => !s.out).sort((a, b) => this.worth(b) - this.worth(a))[0];
    if (best) {
      this.award(best.id, { wins: 1 });
      this.say(`${this.who(best)} wygrywa z majątkiem ${this.worth(best)}.`);
    }
    this.setPhase('scoreboard');
  }

  /* --- licytacja --- */

  private startAuction(): void {
    this.step = 'auction';
    this.auction = { i: this.cur.pos, bid: 0, leader: null, passed: this.seats.filter((s) => s.out || this.away.has(s.id) || s.cash < 10).map((s) => s.id) };
    this.setPhase('playing', AUCTION_OPEN);
    this.settle();
  }

  /** Kończy licytację, gdy nie ma już kto przebić. */
  private settle(force = false): void {
    const a = this.auction!;
    const open = this.seats.filter((s) => !a.passed.includes(s.id) && s.id !== a.leader);
    if (!force && open.length) return;
    const winner = a.leader ? this.seat(a.leader) : undefined;
    if (winner) {
      winner.cash -= a.bid;
      this.owners.set(a.i, winner.id);
      this.say(`${this.who(winner)} wygrywa licytację: ${this.name(a.i)} za ${a.bid}.`);
    } else this.say(`${this.name(a.i)} zostaje bez właściciela.`);
    this.auction = null;
    this.after();
  }

  /* --- handel --- */

  private tradable(id: string, i: number): boolean {
    const g = groupOf(i);
    return this.owners.get(i) === id && !(g >= 0 && GROUPS[g].some((x) => this.houses.get(x)));
  }

  private propose(payload: unknown): boolean {
    const p = (payload ?? {}) as Partial<Record<keyof Offer, unknown>>;
    const from = this.cur;
    const to = this.seat(String(p.to));
    const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(Number))] : []);
    const cash = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
    if (!to || to === from || to.out || this.away.has(to.id) || this.offersLeft < 1) return false;
    const offer: Offer = { from: from.id, to: to.id, give: list(p.give), get: list(p.get), giveCash: cash(p.giveCash), getCash: cash(p.getCash) };
    if (!offer.give.length && !offer.get.length) return false;
    if (!offer.give.every((i) => this.tradable(from.id, i)) || !offer.get.every((i) => this.tradable(to.id, i))) return false;
    if (offer.giveCash > from.cash || offer.getCash > to.cash) return false;
    this.offer = offer;
    this.offersLeft--;
    this.step = 'trade';
    this.setPhase('playing', TRADE);
    return true;
  }

  private closeTrade(accepted: boolean): void {
    const o = this.offer!;
    const from = this.seat(o.from)!;
    const to = this.seat(o.to)!;
    if (accepted) {
      for (const i of o.give) this.owners.set(i, to.id);
      for (const i of o.get) this.owners.set(i, from.id);
      from.cash += o.getCash - o.giveCash;
      to.cash += o.giveCash - o.getCash;
    }
    this.say(accepted ? `${this.who(from)} i ${this.who(to)} dobili targu.` : `${this.who(to)} nie przyjmuje oferty.`);
    this.offer = null;
    this.step = 'roll';
    this.wait();
  }

  private buildable(): number[] {
    const s = this.cur;
    if (this.phase !== 'playing' || this.step !== 'roll') return [];
    return this.owned(s.id).filter((i) => this.fullGroup(s.id, i) && (this.houses.get(i) ?? 0) < 3 && s.cash >= houseCost(i));
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing') return false;
    const data = (payload ?? {}) as { i?: unknown; amount?: unknown };

    if (this.step === 'auction') {
      const a = this.auction!;
      const s = this.seat(playerId);
      if (!s || a.passed.includes(playerId) || playerId === a.leader) return false;
      if (action === 'pass') a.passed.push(playerId);
      else if (action === 'bid') {
        const amount = Math.floor(Number(data.amount));
        if (!(amount >= a.bid + 10) || amount > s.cash) return false;
        a.bid = amount;
        a.leader = playerId;
        this.setPhase('playing', AUCTION_BID);
      } else return false;
      this.settle();
      return true;
    }
    if (this.step === 'trade') {
      const o = this.offer!;
      if (action === 'accept' && playerId === o.to) this.closeTrade(true);
      else if (action === 'reject' && (playerId === o.to || playerId === o.from)) this.closeTrade(false);
      else return false;
      return true;
    }

    if (playerId !== this.cur.id) return false;
    const s = this.cur;
    if (this.step === 'buy') {
      if (action === 'buy' && s.cash >= priceOf(s.pos)) {
        s.cash -= priceOf(s.pos);
        this.owners.set(s.pos, s.id);
        this.say(`${this.who(s)} kupuje: ${this.name(s.pos)}.`);
        this.after();
      } else if (action === 'skip') this.startAuction();
      else return false;
    } else if (action === 'roll') this.roll();
    else if (action === 'offer') return this.propose(payload);
    else if (action === 'pay' && s.jail && s.cash >= FINE) {
      this.pay(s, FINE);
      s.jail = 0;
    } else if (action === 'build') {
      const i = Number(data.i);
      if (!this.buildable().includes(i)) return false;
      s.cash -= houseCost(i);
      this.houses.set(i, (this.houses.get(i) ?? 0) + 1);
    } else return false;
    return true;
  }

  onTimerEnd(): void {
    if (this.step === 'auction') this.settle(true);
    else if (this.step === 'trade') this.closeTrade(false);
    else if (this.step === 'buy') this.startAuction();
    else this.roll();
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.phase !== 'playing') return;
    if (this.step === 'auction') {
      if (!this.auction!.passed.includes(playerId)) this.auction!.passed.push(playerId);
      this.settle();
    } else if (this.step === 'trade') {
      if (playerId === this.offer!.to || playerId === this.offer!.from) this.closeTrade(false);
    } else if (this.cur.id === playerId) this.wait();
  }

  getPublicView(): Pub {
    return {
      stage: this.phase as Pub['stage'],
      theme: this.settings.fortunaTheme,
      seats: this.seats,
      turn: this.cur.id,
      step: this.step,
      dice: this.dice,
      rolls: this.rolls,
      owners: Object.fromEntries(this.owners),
      houses: Object.fromEntries(this.houses),
      log: this.log,
      lap: Math.min(this.lap, this.rounds),
      laps: this.rounds,
      buildable: this.buildable(),
      pot: this.pot,
      auction: this.auction,
      offer: this.offer,
      offersLeft: this.offersLeft
    };
  }

  getPrivateView(): null {
    return null;
  }
}

type Tools = Fortuna['tools'];
const CARDS: [string, (t: Tools, s: Seat) => void][] = [
  ['znaleziony portfel, +150.', (t, s) => t.gain(s, 150)],
  ['wygrana w konkursie, +250.', (t, s) => t.gain(s, 250)],
  ['mandat, −120 do puli.', (t, s) => t.fine(s, 120)],
  ['remont: 40 za każde twoje pole.', (t, s) => t.houseTax(s, 40)],
  ['prosto na Start, +200.', (t, s) => t.start(s)],
  ['kontrola — do aresztu.', (t, s) => t.jail(s)],
  ['urodziny: każdy daje ci 40.', (t, s) => t.collect(s, 40)],
  ['stawiasz pizzę: każdemu po 30.', (t, s) => t.treat(s, 30)]
];

/** Pola do przejścia po rzucie; karta i areszt przenoszą od razu. */
export function walk(from: number, to: number, sum: number): number[] {
  return (from + sum) % SIZE === to ? Array.from({ length: sum }, (_, k) => (from + k + 1) % SIZE) : [to];
}

/** Położenie pola na obwodzie planszy 7×7, od prawego dolnego rogu (liczone od 1). */
function cell(i: number): [number, number] {
  const [x, y] = i <= 6 ? [6 - i, 6] : i <= 12 ? [0, 12 - i] : i <= 18 ? [i - 12, 0] : [6, i - 18];
  return [x + 1, y + 1];
}

const SIGN = {
  station: '<path fill="#fff" d="M12 8h24v26H12Z"/><path fill="#8fd3ff" d="M16 13h16v9H16Z"/><path d="m16 34-5 8m21-8 5 8M13 40h22"/><circle cx="18" cy="28" r="2"/><circle cx="30" cy="28" r="2"/>',
  chance: '<circle fill="#c9b8ff" cx="24" cy="24" r="19"/><path stroke-width="5" d="M17 19c0-9 14-9 14 0 0 5-7 5-7 11"/><circle cx="24" cy="36" r="1.5" fill="#1f2147"/>',
  start: '<path fill="#6ccf4f" d="M6 18h20V8l16 16-16 16V30H6Z"/>',
  jail: '<path fill="#fff" d="M8 8h32v32H8Z"/><path stroke-width="4" d="M17 9v30M24 9v30M31 9v30"/>',
  parking: '<circle fill="#ffc928" cx="24" cy="24" r="19"/><path stroke-width="5" d="M19 36V13h8c10 0 10 13 0 13h-8"/>',
  police: '<path fill="#6c7bff" d="M24 5 41 11v12c0 11-8 17-17 20C15 40 7 34 7 23V11Z"/><path stroke="#fff" stroke-width="4" d="m16 24 6 6 11-12"/>'
};
const HOUSE = '<path fill="#6ccf4f" d="M6 22 24 7l18 15v20H6Z"/>';

function signOf(i: number): string | null {
  if (STATIONS.includes(i)) return SIGN.station;
  if (CHANCE.includes(i)) return SIGN.chance;
  return [SIGN.start, SIGN.jail, SIGN.parking, SIGN.police][CORNER.indexOf(i)] ?? null;
}

function view(): GameView {
  let ctx: ViewContext;
  let pub: Pub;
  let info: number | null = null;
  let trading = false;
  const draft = { to: '', give: new Set<number>(), get: new Set<number>(), giveCash: 0, getCash: 0 };
  const cubes = dice(2);
  const title = h('strong', { class: 'fo-title' });
  const deed = h('div', { class: 'fo-deed' });
  const log = h('ul', { class: 'fo-log', role: 'log', 'aria-live': 'polite' });
  const mid = h('div', { class: 'fo-mid' }, title, cubes.el, deed, log);
  const board = h('div', { class: 'fo-board' });
  const mini = h('div', { class: 'fo-mini', 'aria-hidden': 'true' });
  const turn = h('div', { class: 'fo-turn', role: 'status' });
  const actions = h('div', { class: 'stack' });
  const list = h('ul', { class: 'fo-money' });
  const el = h('div', { class: 'fo' }, h('div', { class: 'fo-side' }, turn, actions), h('div', { class: 'fo-stage' }, board, mini, mid), list);

  const tiles = Array.from({ length: SIZE }, (_, i) => {
    const [x, y] = cell(i);
    const band = h('i', { class: 'fo-band' });
    const sign = signOf(i);
    const label = h('span', { class: 'fo-name' });
    const houses = h('span', { class: 'fo-houses' });
    const price = h('span', { class: 'fo-price' });
    const here = h('span', { class: 'fo-here' });
    const dot = h('i', { style: `grid-column:${x};grid-row:${y}` });
    const node = h('button', { type: 'button', class: `fo-tile${CORNER.includes(i) ? ' corner' : ''}`, style: `--x:${x};--y:${y}`, onClick: () => { info = i; render(); } },
      band, sign ? art(sign, 'fo-sign') : null, label, houses, price, here);
    if (groupOf(i) >= 0) band.style.background = GROUP_COLORS[groupOf(i)];
    board.append(node);
    mini.append(dot);
    return { node, label, houses, price, here, dot };
  });

  /* Pionki idą pole po polu. */
  const pawns = new Map<string, { el: HTMLElement; at: number; path: number[] }>();
  let timer = 0;
  let rolls: number | null = null;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function follow(i: number): void {
    const tile = tiles[i].node;
    if (board.scrollWidth <= board.clientWidth) return;
    board.scrollTo({ left: tile.offsetLeft - (board.clientWidth - tile.offsetWidth) / 2, behavior: reduced() ? 'auto' : 'smooth' });
  }
  function placePawns(): void {
    for (const [id, p] of pawns) {
      const seat = pub.seats.find((s) => s.id === id)!;
      if (seat.out) p.el.remove();
      else if (p.el.parentElement !== tiles[p.at].here) {
        const from = p.el.isConnected ? p.el.getBoundingClientRect() : null;
        tiles[p.at].here.append(p.el);
        if (from && !reduced()) hop(p.el, from, p.path.length ? STEP : 320);
      }
      p.el.classList.toggle('now', id === pub.turn);
    }
    tiles.forEach((t, i) => {
      const here = [...pawns.values()].find((p) => p.at === i && p.el.isConnected);
      t.dot.classList.toggle('now', pawns.get(pub.turn)?.at === i);
      t.dot.classList.toggle('pawn', Boolean(here));
    });
  }
  /* Pionek przeskakuje łukiem z poprzedniego pola zamiast się teleportować. */
  function hop(el: HTMLElement, from: DOMRect, duration: number): void {
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    el.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx / 2}px, ${dy / 2 - 18}px)` }, { transform: 'none' }], { duration, easing: 'ease-in-out' });
  }
  function walkPawns(): void {
    clearTimeout(timer);
    const moving = [...pawns.values()].find((p) => p.path.length);
    if (!moving) return follow(pawns.get(pub.turn)?.at ?? 0);
    moving.at = moving.path.shift()!;
    placePawns();
    follow(moving.at);
    timer = window.setTimeout(walkPawns, STEP);
  }

  const fill = (text: string) => text.replace(/\{([^}]+)\}/g, (_, id: string) => nameOf(ctx.state, id));
  const name = (i: number) => squareName(pub.theme, i);
  const num = (id: string) => pub.seats.findIndex((s) => s.id === id);
  const prop = (i: number, on: boolean, toggle: () => void) =>
    h('button', { type: 'button', class: `fo-prop${on ? ' selected' : ''}`, 'aria-pressed': String(on), onClick: toggle },
      h('i', { style: `background:${GROUP_COLORS[groupOf(i)] ?? '#1f2147'}` }), name(i));
  const money = (label: string, value: number, max: number, set: (n: number) => void) =>
    h('label', { class: 'fo-cash' }, label, h('input', { type: 'number', min: 0, max, step: 10, value: String(value), inputmode: 'numeric', onInput: (e: Event) => set(Number((e.target as HTMLInputElement).value)) }));

  function tradeForm(me: Seat): HTMLElement {
    const owned = (id: string) => Object.entries(pub.owners).filter(([, o]) => o === id).map(([i]) => Number(i))
      .filter((i) => groupOf(i) < 0 || GROUPS[groupOf(i)].every((x) => !pub.houses[x]));
    const others = pub.seats.filter((s) => s.id !== me.id && !s.out);
    const other = others.find((s) => s.id === draft.to);
    const toggle = (set: Set<number>, i: number) => () => { if (!set.delete(i)) set.add(i); render(); };
    return h('div', { class: 'card stack' },
      h('strong', {}, 'Z kim handlujesz?'),
      h('div', { class: 'wrap' }, others.map((s) => h('button', { type: 'button', class: draft.to === s.id ? 'selected' : '', onClick: () => { draft.to = s.id; draft.get.clear(); render(); } }, nameOf(ctx.state, s.id)))),
      other ? [
        h('strong', {}, owned(me.id).length ? 'Dajesz' : 'Dajesz (nie masz pól do oddania)'), h('div', { class: 'wrap' }, owned(me.id).map((i) => prop(i, draft.give.has(i), toggle(draft.give, i)))), money('i gotówkę', draft.giveCash, me.cash, (n) => (draft.giveCash = n)),
        h('strong', {}, 'Chcesz'), h('div', { class: 'wrap' }, owned(other.id).map((i) => prop(i, draft.get.has(i), toggle(draft.get, i)))), money('i gotówkę', draft.getCash, other.cash, (n) => (draft.getCash = n))
      ] : null,
      h('div', { class: 'wrap middle' },
        h('button', { type: 'button', class: 'primary', disabled: !other || !(draft.give.size || draft.get.size), onClick: () => {
          ctx.action('offer', { to: draft.to, give: [...draft.give], get: [...draft.get], giveCash: draft.giveCash, getCash: draft.getCash });
          trading = false;
          render();
        } }, 'Wyślij ofertę'),
        h('button', { type: 'button', onClick: () => { trading = false; render(); } }, 'Anuluj')));
  }

  function controls(): (HTMLElement | null)[] {
    const me = pub.seats.find((s) => s.id === ctx.me);
    const mine = pub.turn === ctx.me;
    const here = pub.seats.find((s) => s.id === pub.turn)!;
    if (pub.step === 'auction' && pub.auction) {
      const a = pub.auction;
      const can = me && !me.out && !a.passed.includes(me.id) && a.leader !== me.id;
      return [h('div', { class: 'card stack center fo-auction' },
        h('strong', {}, `🔨 Licytacja: ${name(a.i)}`),
        h('div', { class: 'big' }, a.leader ? `${a.bid} zł` : 'brak ofert'),
        a.leader ? h('small', {}, a.leader === ctx.me ? 'Prowadzisz' : fill(`Prowadzi: {${a.leader}}`)) : null,
        can ? h('div', { class: 'wrap middle' },
          [10, 50, 100].map((step) => h('button', { type: 'button', class: 'primary', disabled: a.bid + step > me.cash, onClick: () => ctx.action('bid', { amount: a.bid + step }) }, `+${step}`)),
          h('button', { type: 'button', onClick: () => ctx.action('pass') }, 'Pasuję')) : null)];
    }
    if (pub.step === 'trade' && pub.offer) {
      const o = pub.offer;
      const side = (props: number[], cash: number) => [...props.map(name), cash ? `${cash} zł` : ''].filter(Boolean).join(', ') || 'nic';
      return [h('div', { class: 'card stack center' },
        h('strong', {}, fill(`🤝 {${o.from}} → {${o.to}}`)),
        h('div', {}, `Daje: ${side(o.give, o.giveCash)}`), h('div', {}, `Chce: ${side(o.get, o.getCash)}`),
        h('div', { class: 'wrap middle' },
          ctx.me === o.to ? h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('accept') }, 'Biorę') : null,
          ctx.me === o.to || ctx.me === o.from ? h('button', { type: 'button', onClick: () => ctx.action('reject') }, ctx.me === o.to ? 'Odrzucam' : 'Wycofuję') : null))];
    }
    if (!mine || !me) return [];
    if (pub.step === 'buy') {
      const price = priceOf(here.pos);
      return [h('div', { class: 'wrap middle' },
        h('button', { type: 'button', class: 'primary', disabled: me.cash < price, onClick: () => ctx.action('buy') }, `Kupuję za ${price}`),
        h('button', { type: 'button', onClick: () => ctx.action('skip') }, 'Na licytację'))];
    }
    if (trading) return [tradeForm(me)];
    return [
      h('div', { class: 'wrap middle' },
        h('button', { type: 'button', class: 'primary fo-roll', onClick: () => ctx.action('roll') }, 'Rzuć kośćmi'),
        me.jail ? h('button', { type: 'button', disabled: me.cash < FINE, onClick: () => ctx.action('pay') }, `Zapłać ${FINE} i wyjdź`) : null,
        pub.offersLeft && Object.keys(pub.owners).length ? h('button', { type: 'button', onClick: () => { trading = true; draft.give.clear(); draft.get.clear(); draft.giveCash = draft.getCash = 0; render(); } }, '🤝 Handel') : null),
      pub.buildable.length ? h('div', { class: 'wrap middle' }, pub.buildable.map((i) => h('button', { type: 'button', class: 'small', onClick: () => ctx.action('build', { i }) }, `🏠 ${name(i)} (${houseCost(i)})`))) : null
    ];
  }

  function render(): void {
    const nicks = ctx.state.players.map((p) => p.nick);
    const theme = THEMES[pub.theme];
    const shown = info ?? pub.auction?.i ?? pub.seats.find((s) => s.id === pub.turn)!.pos;
    title.textContent = `${theme.label} · kolejka ${pub.lap}/${pub.laps}`;
    el.dataset.theme = pub.theme;

    tiles.forEach((t, i) => {
      const own = pub.owners[i];
      t.node.className = `fo-tile${CORNER.includes(i) ? ' corner' : ''}${own ? ` owned t${num(own)}` : ''}${shown === i ? ' shown' : ''}`;
      t.node.setAttribute('aria-label', name(i));
      t.label.textContent = name(i);
      t.price.textContent = own ? nameOf(ctx.state, own).slice(0, 9) : i === PARKING && pub.pot ? `pula ${pub.pot}` : priceOf(i) ? String(priceOf(i)) : '';
      keyed(t.houses, pub.houses[i] ?? 0, () => Array.from({ length: pub.houses[i] ?? 0 }, () => art(HOUSE, 'fo-house')));
    });

    keyed(deed, [pub.theme, shown, pub.owners, pub.houses, pub.pot, nicks], () => {
      const g = groupOf(shown);
      const price = priceOf(shown);
      const owner = pub.owners[shown];
      const base = baseRent(price);
      const lines = STATIONS.includes(shown) ? [`Cena ${price}`, 'Czynsz 50, a z drugim węzłem 150']
        : price ? [`Cena ${price} · dom ${houseCost(shown)}`, `Czynsz ${base}, komplet ${base * 2}`, `Domy: ${base * 4} / ${base * 9} / ${base * 16}`]
        : CHANCE.includes(shown) ? ['Karta losu'] : shown === 0 ? [`Przejście: +${PASS}`] : shown === PARKING ? [`Zgarniasz pulę: ${pub.pot}`] : shown === JAIL ? ['Tylko odwiedzasz'] : ['Idziesz do aresztu'];
      return [
        h('header', { style: `background:${g >= 0 ? GROUP_COLORS[g] : '#e9e7ff'}` }, name(shown)),
        lines.map((l) => h('p', {}, l)),
        owner ? h('p', {}, 'Właściciel: ', chip(playerOf(ctx.state, owner))) : null
      ];
    });
    keyed(log, [pub.log, nicks], () => pub.log.slice(-3).map((l) => h('li', {}, fill(l))));
    cubes.show(pub.dice ?? [null, null], pub.rolls);

    const mine = pub.turn === ctx.me;
    keyed(turn, [pub.turn, nicks], () => [mine ? h('strong', {}, 'Twój ruch!') : h('span', {}, 'Ruch: ', chip(playerOf(ctx.state, pub.turn)))]);
    turn.classList.toggle('mine', mine);
    keyed(actions, [pub.turn, pub.step, pub.auction, pub.offer, pub.buildable, pub.seats, pub.offersLeft, pub.owners, trading, draft.to, [...draft.give], [...draft.get], nicks], controls);
    keyed(list, [pub.seats, pub.owners, pub.houses, nicks], () => pub.seats.map((s, n) => h('li', { class: `t${n}${s.out ? ' out' : ''}` },
      h('u', { class: 'fo-token' }, String(n + 1)), chip(playerOf(ctx.state, s.id)),
      h('span', { class: 'fo-owned' }, Object.entries(pub.owners).filter(([, o]) => o === s.id).map(([i]) => h('i', { title: name(Number(i)), style: `background:${GROUP_COLORS[groupOf(Number(i))] ?? '#1f2147'}` }))),
      h('b', {}, s.out ? 'bankrut' : `${s.cash} zł`))));
    placePawns();
  }

  /* Zmiany gotówki: kwota wyskakuje przy graczu i brzęczy. */
  const cash = new Map<string, number>();
  let wasTurn = '';
  function effects(): void {
    let paid = false;
    pub.seats.forEach((s, n) => {
      const before = cash.get(s.id);
      cash.set(s.id, s.cash);
      if (before === undefined || before === s.cash) return;
      paid = true;
      const delta = s.cash - before;
      const tag = h('em', { class: `fo-delta ${delta > 0 ? 'plus' : 'minus'}`, 'aria-hidden': 'true' }, `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`);
      list.children[n]?.append(tag);
      window.setTimeout(() => tag.remove(), 1600);
    });
    if (paid) play('coin');
    if (wasTurn && wasTurn !== pub.turn && pub.turn === ctx.me) play('turn');
    wasTurn = pub.turn;
  }

  return {
    el,
    update(next) {
      ctx = next;
      pub = ctx.state.gamePublic as Pub;
      const rolled = rolls !== null && rolls !== pub.rolls;
      if (rolled) info = null;
      rolls = pub.rolls;
      if (pub.turn !== ctx.me || pub.step !== 'roll') trading = false;
      pub.seats.forEach((s, n) => {
        let p = pawns.get(s.id);
        if (!p) {
          p = { el: h('b', { class: `fo-pawn t${n}` }, String(n + 1)), at: s.pos, path: [] };
          pawns.set(s.id, p);
          return;
        }
        const goal = p.path.at(-1) ?? p.at;
        if (goal === s.pos) return;
        const sum = rolled && pub.dice ? pub.dice[0] + pub.dice[1] : 0;
        if (reduced()) [p.at, p.path] = [s.pos, []];
        else p.path.push(...walk(goal, s.pos, sum));
      });
      const first = !board.dataset.ready;
      board.dataset.ready = '1';
      render();
      effects();
      if (first) requestAnimationFrame(() => follow(pawns.get(pub.turn)?.at ?? 0));
      else walkPawns();
    },
    destroy() {
      clearTimeout(timer);
    }
  };
}

export const FORTUNA_THEMES = (Object.keys(THEMES) as Theme[]).map((k) => [k, THEMES[k].label] as const);

export const fortuna: GameDef = {
  id: 'fortuna',
  name: 'Fortuna',
  blurb: 'Kupuj, licytuj, handluj i nie zbankrutuj.',
  icon: '🏘️',
  theme: 'g-fo',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: [
    'Rzucaj kośćmi i kupuj wolne pola. Na cudzym płacisz czynsz.',
    'Nie chcesz lub nie możesz kupić? Pole idzie na licytację dla wszystkich.',
    'W swojej turze przed rzutem możesz handlować polami i gotówką (do 3 ofert).',
    'Komplet koloru podwaja czynsz i pozwala budować do 3 domów.',
    'Mandaty i kary trafiają do puli; zgarnia ją ten, kto stanie na Parkingu. Start daje +200, dublet kolejny rzut.',
    'Gdy brakuje pieniędzy, domy i pola sprzedają się za pół ceny. Po ostatniej kolejce wygrywa najbogatszy.'
  ],
  minPlayers: 2,
  defaultRounds: 10,
  defaultCategories: [],
  load: async () => null,
  canStart: (ids) => (ids.length > 8 ? 'Fortuna jest dla 2–8 graczy.' : null),
  create: () => new Fortuna(),
  view
};
