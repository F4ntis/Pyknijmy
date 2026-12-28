import type { RoomSettings } from '../core/contracts';
import { chip, h, keyed } from '../ui/dom';
import { BasePlugin, playerOf, type GameDef, type GameView } from './common';

const TURN = 30_000;
const AWAY = 1200;
const START_CASH = 1500;
const PASS = 200;
const FINE = 50;
const JAIL = 8;
const GO_JAIL = 24;
const STATIONS = [4, 12, 20, 28];
const CHANCE = [2, 10, 18, 26];
const GROUPS = [[1, 3], [5, 6, 7], [9, 11], [13, 14, 15], [17, 19], [21, 22, 23], [25, 27], [29, 30, 31]];
const PRICES = [60, 100, 140, 180, 220, 260, 320, 400];
const GROUP_COLORS = ['#92400e', '#0ea5e9', '#db2777', '#ea580c', '#dc2626', '#eab308', '#16a34a', '#1d4ed8'];

export type Theme = RoomSettings['fortunaTheme'];
/** Nazwy: 8 dzielnic i 4 węzły przesiadkowe. */
const THEMES: Record<Theme, { label: string; groups: string[][]; stations: string[] }> = {
  slask: {
    label: 'Śląsk',
    groups: [['Pyskowice', 'Knurów'], ['Tarnowskie Góry', 'Piekary', 'Świętochłowice'], ['Zabrze', 'Ruda Śląska'], ['Bytom', 'Chorzów', 'Siemianowice'], ['Mysłowice', 'Jaworzno'], ['Rybnik', 'Żory', 'Jastrzębie'], ['Tychy', 'Bielsko'], ['Gliwice', 'Sosnowiec', 'Katowice']],
    stations: ['Dworzec Gliwice', 'Lotnisko Pyrzowice', 'Port Gliwice', 'Dworzec Katowice']
  },
  kosmos: {
    label: 'Kosmos',
    groups: [['Ceres', 'Westa'], ['Merkury', 'Wenus', 'Mars'], ['Fobos', 'Deimos'], ['Io', 'Europa', 'Ganimedes'], ['Tytan', 'Rea'], ['Uran', 'Neptun', 'Pluton'], ['Proxima b', 'Kepler'], ['Syriusz', 'Wega', 'Andromeda']],
    stations: ['Rakieta', 'Winda orbitalna', 'Prom', 'Stacja']
  },
  net: {
    label: 'Internet',
    groups: [['Czat', 'Forum'], ['Blog', 'Podcast', 'Newsletter'], ['Mem', 'GIF'], ['Stream', 'Klip', 'Rolka'], ['Serwer', 'Chmura'], ['Gra indie', 'Speedrun', 'E-sport'], ['Viral', 'Trend'], ['Algorytm', 'Metaświat', 'Sztuczna inteligencja']],
    stations: ['Router', 'Światłowód', 'Wi-Fi', 'Satelita']
  }
};

const groupOf = (i: number) => GROUPS.findIndex((g) => g.includes(i));
export function priceOf(i: number): number {
  if (STATIONS.includes(i)) return 200;
  const g = groupOf(i);
  return g < 0 ? 0 : PRICES[g];
}
const houseCost = (i: number) => priceOf(i) / 2;
export function squareName(theme: Theme, i: number): string {
  const t = THEMES[theme];
  if (i === 0) return 'Start';
  if (i === JAIL) return 'Areszt';
  if (i === 16) return 'Parking';
  if (i === GO_JAIL) return 'Do aresztu!';
  if (CHANCE.includes(i)) return 'Los';
  if (STATIONS.includes(i)) return t.stations[STATIONS.indexOf(i)];
  const g = groupOf(i);
  return t.groups[g][GROUPS[g].indexOf(i)];
}

interface Seat {
  id: string;
  cash: number;
  pos: number;
  jail: number;
  out: boolean;
}
interface Pub {
  stage: 'preload' | 'playing' | 'scoreboard';
  theme: Theme;
  seats: Seat[];
  turn: string;
  step: 'roll' | 'buy';
  dice: [number, number] | null;
  owners: Record<number, string>;
  houses: Record<number, number>;
  log: string[];
  lap: number;
  laps: number;
  buildable: number[];
}

export class Fortuna extends BasePlugin<Pub, null> {
  id = 'fortuna' as const;
  private seats: Seat[] = [];
  private turn = 0;
  private lap = 1;
  private step: Pub['step'] = 'roll';
  private dice: [number, number] | null = null;
  private doubles = 0;
  private owners = new Map<number, string>();
  private houses = new Map<number, number>();
  private log: string[] = [];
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
  private wait(): void {
    this.setPhase('playing', this.away.has(this.cur.id) ? AWAY : TURN);
  }
  private say(text: string): void {
    this.log = [...this.log, text].slice(-4);
  }
  private who(s: Seat): string {
    return `Gracz ${this.seats.indexOf(s) + 1}`;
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
    if (STATIONS.includes(i)) return 25 * 2 ** (STATIONS.filter((x) => this.owners.get(x) === owner).length - 1);
    const base = priceOf(i) / 10;
    const level = this.houses.get(i) ?? 0;
    return level ? base * [0, 5, 12, 22][level] : this.fullGroup(owner, i) ? base * 2 : base;
  }

  /** Płatność z przymusową wyprzedażą; kto nie da rady, bankrutuje. */
  private pay(s: Seat, amount: number, to?: Seat): void {
    const before = s.cash;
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
    if (to) to.cash += s.cash < 0 ? Math.max(0, amount + s.cash, before) : amount;
    if (s.cash < 0) {
      s.cash = 0;
      s.out = true;
      for (const i of this.owned(s.id)) this.owners.delete(i);
      this.say(`${this.who(s)} bankrutuje.`);
    }
  }

  private jail(s: Seat): void {
    s.pos = JAIL;
    s.jail = 3;
    this.doubles = 0;
  }

  private moveBy(s: Seat, n: number): void {
    if (s.pos + n >= 32) s.cash += PASS;
    s.pos = (s.pos + n) % 32;
    this.land(s);
  }

  private land(s: Seat): void {
    const i = s.pos;
    const theme = this.settings.fortunaTheme;
    if (i === GO_JAIL) {
      this.say(`${this.who(s)} trafia do aresztu.`);
      return this.jail(s);
    }
    if (CHANCE.includes(i)) return CARDS[this.card()].run(this, s);
    const price = priceOf(i);
    if (!price) return;
    const owner = this.seats.find((x) => x.id === this.owners.get(i));
    if (!owner) {
      if (s.cash >= price) this.step = 'buy';
    } else if (owner !== s) {
      const rent = this.rent(i);
      this.say(`${this.who(s)} płaci ${rent} za ${squareName(theme, i)}.`);
      this.pay(s, rent, owner);
    }
  }

  private roll(): void {
    const s = this.cur;
    this.dice = [this.die(), this.die()];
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
    if (this.doubles && !this.cur.out && !this.cur.jail) {
      if (this.alive() < 2) return this.finish();
      return this.wait();
    }
    this.endTurn();
  }

  private alive(): number {
    return this.seats.filter((s) => !s.out).length;
  }

  private endTurn(): void {
    this.step = 'roll';
    this.doubles = 0;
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

  private buildable(): number[] {
    const s = this.cur;
    if (this.phase !== 'playing' || this.step !== 'roll') return [];
    return this.owned(s.id).filter((i) => this.fullGroup(s.id, i) && (this.houses.get(i) ?? 0) < 3 && s.cash >= houseCost(i));
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    if (this.phase !== 'playing' || playerId !== this.cur.id) return false;
    const s = this.cur;
    if (this.step === 'buy') {
      if (action === 'buy') {
        s.cash -= priceOf(s.pos);
        this.owners.set(s.pos, s.id);
        this.say(`${this.who(s)} kupuje ${squareName(this.settings.fortunaTheme, s.pos)}.`);
      } else if (action !== 'skip') return false;
      this.after();
    } else if (action === 'roll') this.roll();
    else if (action === 'pay' && s.jail && s.cash >= FINE) {
      s.cash -= FINE;
      s.jail = 0;
    } else if (action === 'build') {
      const i = Number((payload as { i?: unknown } | null)?.i);
      if (!this.buildable().includes(i)) return false;
      s.cash -= houseCost(i);
      this.houses.set(i, (this.houses.get(i) ?? 0) + 1);
    } else return false;
    return true;
  }

  onTimerEnd(): void {
    if (this.step === 'buy') this.after();
    else this.roll();
  }

  override onPlayerLeave(playerId: string): void {
    super.onPlayerLeave(playerId);
    if (this.phase === 'playing' && this.cur.id === playerId) this.wait();
  }

  /** Dla kart losu. */
  card$ = {
    others: (s: Seat) => this.seats.filter((x) => x !== s && !x.out),
    pay: (s: Seat, n: number, to?: Seat) => this.pay(s, n, to),
    jail: (s: Seat) => this.jail(s),
    say: (s: Seat, text: string) => this.say(`${this.who(s)}: ${text}`)
  };

  getPublicView(): Pub {
    return {
      stage: this.phase as Pub['stage'],
      theme: this.settings.fortunaTheme,
      seats: this.seats,
      turn: this.cur.id,
      step: this.step,
      dice: this.dice,
      owners: Object.fromEntries(this.owners),
      houses: Object.fromEntries(this.houses),
      log: this.log,
      lap: Math.min(this.lap, this.rounds),
      laps: this.rounds,
      buildable: this.buildable()
    };
  }

  getPrivateView(): null {
    return null;
  }
}

const CARDS: { run(g: Fortuna, s: Seat): void }[] = (
  [
    ['znaleziony portfel, +100.', (_g, s) => void (s.cash += 100)],
    ['wygrana w konkursie, +200.', (_g, s) => void (s.cash += 200)],
    ['naprawa telefonu, −50.', (g, s) => g.card$.pay(s, 50)],
    ['rachunek za prąd, −100.', (g, s) => g.card$.pay(s, 100)],
    ['wracasz na Start, +200.', (_g, s) => void ((s.pos = 0), (s.cash += PASS))],
    ['kontrola — idziesz do aresztu.', (g, s) => g.card$.jail(s)],
    ['urodziny: każdy daje ci 10.', (g, s) => g.card$.others(s).forEach((x) => g.card$.pay(x, 10, s))],
    ['stawiasz pizzę: każdemu po 20.', (g, s) => g.card$.others(s).forEach((x) => s.out || g.card$.pay(s, 20, x))]
  ] as [string, (g: Fortuna, s: Seat) => void][]
).map(([text, run]) => ({
  run(g: Fortuna, s: Seat) {
    g.card$.say(s, text);
    run(g, s);
  }
}));

/** Pola po obwodzie planszy 9×9, od prawego dolnego rogu. */
function place(i: number): string {
  const [x, y] = i <= 8 ? [9 - i, 9] : i <= 16 ? [1, 17 - i] : i <= 24 ? [i - 15, 1] : [9, i - 23];
  return `grid-column:${x};grid-row:${y}`;
}

function view(): GameView {
  const el = h('div', { class: 'stack' });
  let info: number | null = null;
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const render = () =>
        keyed(el, [pub, info, ctx.state.players.map((p) => p.nick)], () => {
          const mine = pub.turn === ctx.me;
          const me = pub.seats.find((s) => s.id === ctx.me);
          const num = (id: string) => pub.seats.findIndex((s) => s.id === id);
          const here = pub.seats.find((s) => s.id === pub.turn)!;
          const shown = info ?? here.pos;
          const owner = pub.owners[shown];
          return [
            h('div', { class: 'mono-board' },
              Array.from({ length: 32 }, (_, i) => {
                const g = groupOf(i);
                const own = pub.owners[i];
                return h('button', { type: 'button', class: `mono${own ? ` owned t${num(own)}` : ''}${shown === i ? ' shown' : ''}`, style: place(i), 'aria-label': squareName(pub.theme, i), onClick: () => { info = i; render(); } },
                  g >= 0 ? h('i', { style: `background:${GROUP_COLORS[g]}` }, '▪'.repeat(pub.houses[i] ?? 0)) : null,
                  h('span', {}, STATIONS.includes(i) ? '🚉' : CHANCE.includes(i) ? '❓' : squareName(pub.theme, i).slice(0, 7)),
                  h('b', {}, pub.seats.map((s, n) => (!s.out && s.pos === i ? h('u', { class: `t${n}` }, String(n + 1)) : null))));
              }),
              h('div', { class: 'mono-mid' },
                h('small', {}, `Okrążenie ${pub.lap}/${pub.laps}`),
                h('div', { class: 'big' }, pub.dice ? `🎲 ${pub.dice[0]} + ${pub.dice[1]}` : '🎲'),
                h('strong', {}, squareName(pub.theme, shown)),
                priceOf(shown) ? h('small', {}, `Cena ${priceOf(shown)}${owner ? ` · właściciel: gracz ${num(owner) + 1}` : ' · wolne'}`) : null)),
            h('p', { class: 'center muted', role: 'status' }, pub.log.join(' ')),
            h('div', { class: 'center' }, mine ? h('strong', {}, 'Twój ruch!') : h('span', {}, 'Ruch: ', chip(playerOf(ctx.state, pub.turn)))),
            mine && h('div', { class: 'wrap middle' }, pub.step === 'buy'
              ? [h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('buy') }, `Kupuję za ${priceOf(here.pos)}`),
                  h('button', { type: 'button', onClick: () => ctx.action('skip') }, 'Rezygnuję')]
              : [h('button', { type: 'button', class: 'primary', onClick: () => { info = null; ctx.action('roll'); } }, '🎲 Rzuć kośćmi'),
                  me?.jail ? h('button', { type: 'button', disabled: me.cash < FINE, onClick: () => ctx.action('pay') }, `Zapłać ${FINE} i wyjdź`) : null,
                  ...pub.buildable.map((i) => h('button', { type: 'button', class: 'small', onClick: () => ctx.action('build', { i }) }, `🏠 ${squareName(pub.theme, i)} (${houseCost(i)})`))]),
            h('ul', { class: 'list' }, pub.seats.map((s, n) => h('li', {}, h('u', { class: `token t${n}` }, String(n + 1)), ' ', chip(playerOf(ctx.state, s.id)),
              s.out ? ' — bankrut' : ` ${s.cash}${s.jail ? ' · w areszcie' : ''} · pól: ${Object.values(pub.owners).filter((o) => o === s.id).length}`)))
          ];
        });
      render();
    }
  };
}

export const FORTUNA_THEMES = (Object.keys(THEMES) as Theme[]).map((k) => [k, THEMES[k].label] as const);

export const fortuna: GameDef = {
  id: 'fortuna',
  name: 'Fortuna',
  blurb: 'Kupuj dzielnice, buduj i nie zbankrutuj.',
  icon: '🏘️',
  theme: 'g-fo',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: ['Rzucaj kośćmi i kupuj wolne pola. Na cudzym płacisz czynsz.', 'Komplet koloru podwaja czynsz i pozwala budować (do 3 domów) przed rzutem.', 'Za przejście przez Start +200. Dublet daje kolejny rzut, trzy z rzędu — areszt.', 'Gdy brakuje pieniędzy, domy i pola sprzedają się same za pół ceny. Po ostatnim okrążeniu wygrywa najbogatszy. Bez handlu i licytacji.'],
  minPlayers: 2,
  defaultRounds: 15,
  defaultCategories: [],
  load: async () => null,
  canStart: (ids) => (ids.length > 8 ? 'Fortuna jest dla 2–8 graczy.' : null),
  create: () => new Fortuna(),
  view
};
