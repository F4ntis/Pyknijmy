import type { RoomSettings } from '../../core/contracts';
import { dice, movePawn, type Spot } from '../../ui/board';
import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, playerOf, type GameDef, type GameView } from '../common';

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
  },
  polska: {
    label: 'Polska',
    groups: [['Radom', 'Kielce'], ['Opole', 'Rzeszów', 'Olsztyn'], ['Toruń', 'Białystok'], ['Lublin', 'Bydgoszcz', 'Szczecin'], ['Łódź', 'Katowice'], ['Poznań', 'Gdynia', 'Sopot'], ['Wrocław', 'Gdańsk'], ['Zakopane', 'Kraków', 'Warszawa']],
    stations: ['PKP', 'Lotnisko', 'Prom', 'Autostrada']
  },
  swiat: {
    label: 'Świat',
    groups: [['Kair', 'Delhi'], ['Ateny', 'Praga', 'Lizbona'], ['Wiedeń', 'Madryt'], ['Rzym', 'Berlin', 'Amsterdam'], ['Seul', 'Toronto'], ['Sydney', 'Dubaj', 'Singapur'], ['Paryż', 'Londyn'], ['Zurych', 'Tokio', 'Nowy Jork']],
    stations: ['Heathrow', 'JFK', 'Narita', 'Changi']
  },
  jedzenie: {
    label: 'Jedzenie',
    groups: [['Chleb', 'Bułka'], ['Zupa', 'Żurek', 'Rosół'], ['Pierogi', 'Bigos'], ['Burger', 'Kebab', 'Pizza'], ['Sushi', 'Ramen'], ['Lody', 'Gofry', 'Sernik'], ['Stek', 'Homar'], ['Trufle', 'Kawior', 'Szafran']],
    stations: ['Bar mleczny', 'Food truck', 'Piekarnia', 'Targ']
  },
  gry: {
    label: 'Gry wideo',
    groups: [['Pong', 'Tetris'], ['Pac-Man', 'Snake', 'Mario'], ['Sonic', 'Zelda'], ['Doom', 'Quake', 'Diablo'], ['The Sims', 'Gothic'], ['Portal', 'Skyrim', 'Fortnite'], ['Wiedźmin', 'Elden Ring'], ['Minecraft', 'GTA', 'Half-Life 3']],
    stations: ['Steam', 'PlayStation', 'Xbox', 'Switch']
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
  rolls: number;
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
  private rolls = 0;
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
      rolls: this.rolls,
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

/** Pola po obwodzie planszy 9×9, od prawego dolnego rogu (współrzędne od 0). */
function xy(i: number): Spot {
  const [x, y] = i <= 8 ? [8 - i, 8] : i <= 16 ? [0, 16 - i] : i <= 24 ? [i - 16, 0] : [8, i - 24];
  return [x, y];
}
const ICONS: Record<Theme, string[]> = { slask: ['🚉', '✈️', '⚓', '🚆'], kosmos: ['🚀', '🛗', '🛸', '🛰️'], net: ['📡', '🔌', '📶', '🛰️'], polska: ['🚆', '✈️', '⛴️', '🛣️'], swiat: ['✈️', '🛫', '🛬', '🧳'], jedzenie: ['🥛', '🚚', '🥐', '🧺'], gry: ['🎮', '🕹️', '🎯', '👾'] };
const CORNERS: Record<number, string> = { 0: '🏁', [JAIL]: '🚔', 16: '🅿️', [GO_JAIL]: '👮' };

/** Pola do przeskoczenia: po rzucie pionek idzie po planszy, karta i areszt przenoszą od razu. */
export function walk(from: number, to: number, sum: number): number[] {
  return (from + sum) % 32 === to ? Array.from({ length: sum }, (_, k) => (from + k + 1) % 32) : [to];
}

function view(): GameView {
  const cells = h('div', { class: 'mono-board' });
  const mid = h('div', { class: 'mono-mid' });
  const title = h('div', { class: 'mono-title' });
  const cubes = dice(2);
  const deed = h('div', { class: 'deed' });
  mid.append(title, cubes.el, deed);
  const layer = h('div', { class: 'pawns', style: '--pad:6px', 'aria-hidden': 'true' });
  const turn = h('div', { class: 'turn', role: 'status' });
  const actions = h('div', { class: 'stack' });
  const list = h('ul', { class: 'money' });
  const el = h('div', { class: 'table-game' }, h('div', { class: 'board-wrap mono-wrap' }, cells, layer), h('div', { class: 'side-panel' }, turn, actions, list));
  const pawns = new Map<string, { el: HTMLElement; pos: number }>();
  let info: number | null = null;
  let rolls: number | null = null;
  return {
    el,
    update(ctx) {
      const pub = ctx.state.gamePublic as Pub;
      const nicks = ctx.state.players.map((p) => p.nick);
      const num = (id: string) => pub.seats.findIndex((s) => s.id === id);
      const mine = pub.turn === ctx.me;
      const me = pub.seats.find((s) => s.id === ctx.me);
      const here = pub.seats.find((s) => s.id === pub.turn)!;
      const theme = THEMES[pub.theme];
      const rolled = rolls !== null && rolls !== pub.rolls;
      if (rolled) info = null;
      rolls = pub.rolls;

      const render = () => {
        const shown = info ?? here.pos;
        keyed(cells, [pub.theme, pub.owners, pub.houses, shown], () => [
          ...Array.from({ length: 32 }, (_, i) => {
            const g = groupOf(i);
            const own = pub.owners[i];
            const [x, y] = xy(i);
            const icon = STATIONS.includes(i) ? ICONS[pub.theme][STATIONS.indexOf(i)] : CHANCE.includes(i) ? '❓' : CORNERS[i];
            const name = squareName(pub.theme, i);
            // Słowa idą w osobnych wierszach, a czcionkę dobiera najdłuższe z nich.
            const words = name.split(' ');
            const fit = `--len:${Math.max(...words.map((w) => w.length), 6)}`;
            return h('button', { type: 'button', class: `mono${own ? ` owned t${num(own)}` : ''}${CORNERS[i] ? ' corner' : ''}${CHANCE.includes(i) ? ' luck' : ''}${shown === i ? ' shown' : ''}`, style: `grid-column:${x + 1};grid-row:${y + 1}`, 'aria-label': name, onClick: () => { info = i; render(); } },
              g >= 0 ? h('i', { style: `background:${GROUP_COLORS[g]}` }, '🏠'.repeat(pub.houses[i] ?? 0)) : null,
              icon ? h('em', {}, icon) : null,
              g >= 0 ? [h('span', { class: 'full', style: fit }, words.map((w) => h('span', {}, w))), h('span', { class: 'short' }, name.slice(0, 5))] : null,
              priceOf(i) ? h('span', { class: 'price' }, String(priceOf(i))) : null);
          }),
          mid
        ]);
        keyed(deed, [pub.theme, shown, pub.owners, pub.houses, nicks], () => {
          const g = groupOf(shown);
          const price = priceOf(shown);
          const owner = pub.owners[shown];
          const base = price / 10;
          return [
            h('header', { style: `background:${g >= 0 ? GROUP_COLORS[g] : '#443a33'}` }, squareName(pub.theme, shown)),
            price ? h('p', {}, `Cena ${price}`) : h('p', {}, CHANCE.includes(shown) ? 'Karta losu' : shown === 0 ? `Przejście: +${PASS}` : ''),
            price ? h('p', {}, STATIONS.includes(shown) ? 'Czynsz 25–200' : `Czynsz ${base}, z domem od ${base * 5}`) : null,
            price ? h('p', {}, owner ? `Właściciel: gracz ${num(owner) + 1}` : 'Wolne') : null
          ];
        });
      };
      title.textContent = `${theme.label}, okrążenie ${pub.lap}/${pub.laps}`;
      mid.className = `mono-mid ${pub.theme}`;
      render();
      cubes.show(pub.dice ?? [null, null], pub.rolls);

      pub.seats.forEach((s, n) => {
        let p = pawns.get(s.id);
        if (!p) {
          p = { el: h('b', { class: `mono-pawn t${n}` }, String(n + 1)), pos: s.pos };
          pawns.set(s.id, p);
          layer.append(p.el);
        }
        // Przesunięcie w obrębie pola, żeby pionki się nie zasłaniały.
        const place = (i: number): Spot => { const [x, y] = xy(i); return [x + ((n % 4) - 1.5) * 0.2, y + (n < 4 ? 0.1 : -0.25)]; };
        const sum = rolled && pub.dice ? pub.dice[0] + pub.dice[1] : 0;
        movePawn(p.el, 9, place(s.pos), p.pos === s.pos ? [] : walk(p.pos, s.pos, sum).map(place));
        p.pos = s.pos;
        p.el.hidden = s.out;
        p.el.classList.toggle('now', s.id === pub.turn);
      });

      keyed(turn, [pub.turn, pub.log, nicks], () => [
        h('div', {}, mine ? h('strong', {}, 'Twój ruch!') : h('span', {}, 'Ruch: ', chip(playerOf(ctx.state, pub.turn)))),
        h('small', {}, pub.log.slice(-2).join(' '))
      ]);
      turn.classList.toggle('mine', mine);
      keyed(actions, [mine, pub.step, here, pub.buildable], () => mine ? [h('div', { class: 'wrap middle' }, pub.step === 'buy'
        ? [h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('buy') }, `Kupuję za ${priceOf(here.pos)}`),
            h('button', { type: 'button', onClick: () => ctx.action('skip') }, 'Rezygnuję')]
        : [h('button', { type: 'button', class: 'primary', onClick: () => ctx.action('roll') }, 'Rzuć kośćmi'),
            me?.jail ? h('button', { type: 'button', disabled: me.cash < FINE, onClick: () => ctx.action('pay') }, `Zapłać ${FINE} i wyjdź`) : null,
            ...pub.buildable.map((i) => h('button', { type: 'button', class: 'small', onClick: () => ctx.action('build', { i }) }, `🏠 ${squareName(pub.theme, i)} (${houseCost(i)})`))])] : []);
      keyed(list, [pub.seats, pub.owners, nicks], () => pub.seats.map((s, n) => h('li', { class: `t${n}${s.out ? ' out' : ''}` }, h('u', { class: 'token' }, String(n + 1)), chip(playerOf(ctx.state, s.id)),
        h('small', {}, s.out ? 'bankrut' : `${s.jail ? 'areszt, ' : ''}pól: ${Object.values(pub.owners).filter((o) => o === s.id).length}`), h('b', {}, `${s.cash} zł`))));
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
