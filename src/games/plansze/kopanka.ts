import { play } from '../../core/sound';
import { chip, h, keyed } from '../../ui/dom';
import '../../styles/arcade.css';
import { BasePlugin, playerOf, type GameDef, type GameView, type ViewContext } from '../common';
import { TEAM_NAMES, teamsOf } from '../teams';
import { BR, botInput, DT, H, mover, movePlayer, step, unstick, W, type Ball, type Mover } from './kopankaEngine';
import { drawPitch, type Scene } from './kopankaDraw';
import type { RoomSettings } from '../../core/contracts';

const MATCH = 180_000;
const GOLDEN = 60_000;
const CHEER = 1.6;
const READY = 1.5;
const BOOST_EVERY = 11;
export const BOOSTS = ['turbo', 'strong', 'freeze'] as const;
export type Boost = (typeof BOOSTS)[number];

type Kicker = Mover & { team: 0 | 1; bot: boolean };

export interface Pub {
  stage: 'preload' | 'playing' | 'scoreboard';
  score: [number, number];
  /** [id, drużyna, x, y, vx, vy, kondycja 0–100, flagi: 1 turbo, 2 mocny strzał, 4 zamrożony] */
  players: [string, 0 | 1, number, number, number, number, number, number][];
  ball: [number, number, number, number, number];
  /** Świętowanie gola; `scorer` to id strzelca. */
  cheer: boolean;
  scorer: string | null;
  /** Odliczanie przed wznowieniem. */
  ready: boolean;
  golden: boolean;
  boost: [Boost, number, number] | null;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export class Kopanka extends BasePlugin<Pub, null> {
  id = 'kopanka' as const;
  private kickers: Kicker[] = [];
  private ball: Ball = { x: 0, y: 0, vx: 0, vy: 0 };
  private score: [number, number] = [0, 0];
  private cheer = 0;
  private ready = 0;
  private golden = false;
  private scorer: string | null = null;
  private boost: Pub['boost'] = null;
  private nextBoost = BOOST_EVERY;
  private stall = { x: 0, y: 0, t: 0 };
  private last = 0;
  private due = 0;
  private sent = 0;
  private now: () => number;
  private rnd: () => number;

  constructor(now: () => number = () => performance.now(), rnd: () => number = Math.random) {
    super();
    this.now = now;
    this.rnd = rnd;
  }

  protected setup(): void {
    const { teams } = teamsOf(this.ids, this.settings);
    const size = this.settings.kopankaBots ? Math.max(this.settings.kopankaBots, teams[0].length, teams[1].length) : 0;
    this.kickers = teams.flatMap((ids, team) => {
      const bots = Array.from({ length: Math.max(0, size - ids.length) }, (_, i) => `bot${team}${i}`);
      return [...ids, ...bots].map((id) => ({ ...mover(id), team: team as 0 | 1, bot: bots.includes(id) }));
    });
    this.roundNo = 1;
    this.kickoff();
    this.setPhase('preload', 2500);
  }

  private kickoff(): void {
    Object.assign(this.ball, { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0, by: undefined });
    for (const team of [0, 1] as const) {
      const mates = this.kickers.filter((k) => k.team === team);
      mates.forEach((k, i) => Object.assign(k, { x: team ? W * 0.75 : W * 0.25, y: (H * (i + 1)) / (mates.length + 1), vx: 0, vy: 0, stamina: 1, turbo: 0, power: 0, ice: 0 }));
    }
    this.boost = null;
    this.nextBoost = BOOST_EVERY;
  }

  onTimerEnd(): void {
    if (this.phase === 'preload') {
      this.last = this.now();
      this.setPhase('playing', MATCH);
    } else if (!this.golden && this.score[0] === this.score[1]) {
      this.golden = true;
      this.setPhase('playing', GOLDEN);
    } else this.finish();
  }

  private finish(): void {
    const [a, b] = this.score;
    if (a !== b) for (const k of this.kickers) if (!k.bot && k.team === (a > b ? 0 : 1)) this.award(k.id, { wins: 1 });
    this.setPhase('scoreboard');
  }

  private playing(): Kicker[] {
    return this.kickers.filter((k) => !this.away.has(k.id));
  }

  private think(players: Kicker[]): void {
    const near = (k: Kicker) => Math.hypot(k.x - this.ball.x, k.y - this.ball.y);
    for (const team of [0, 1] as const) {
      const bots = players.filter((k) => k.team === team && k.bot).sort((a, b) => near(a) - near(b));
      // Bot goni piłkę, jeśli jest bliżej niż ludzie z jego drużyny (z zapasem).
      const human = Math.min(Infinity, ...players.filter((k) => k.team === team && !k.bot).map(near));
      bots.forEach((b, i) => (b.input = botInput(b, team, i === 0 && near(b) < human + 8, i, this.ball)));
    }
  }

  private boosts(players: Kicker[]): void {
    if (!this.boost) {
      if ((this.nextBoost -= DT) > 0) return;
      this.boost = [BOOSTS[Math.floor(this.rnd() * BOOSTS.length)], r1(W * (0.2 + this.rnd() * 0.6)), r1(H * (0.12 + this.rnd() * 0.76))];
      return;
    }
    const [kind, x, y] = this.boost;
    const taker = players.find((k) => Math.hypot(k.x - x, k.y - y) < 4.4);
    if (!taker) return;
    if (kind === 'turbo') {
      taker.turbo = 6;
      taker.stamina = 1;
    } else if (kind === 'strong') taker.power = 8;
    else for (const k of players) if (k.team !== taker.team) k.ice = 1.6;
    this.boost = null;
    this.nextBoost = BOOST_EVERY;
  }

  override tick(): boolean | 'frame' {
    if (this.phase !== 'playing') return false;
    const now = this.now();
    // Przy uśpionej karcie Hosta czas fizyki zwalnia, zamiast przeskakiwać.
    this.due += Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    const state = () => `${this.score}:${this.cheer > 0}:${this.ready > 0}:${this.boost}`;
    const before = state();
    // Niepełny krok czeka na następny tick, więc gra nie przyspiesza ani nie zwalnia.
    for (; this.due >= DT - 1e-9; this.due -= DT) {
      if (this.cheer > 0) {
        if ((this.cheer -= DT) <= 0) {
          this.kickoff();
          this.ready = READY;
        }
        continue;
      }
      if (this.ready > 0) {
        this.ready -= DT;
        continue;
      }
      const players = this.playing();
      this.think(players);
      this.boosts(players);
      const goal = step(players, this.ball);
      if (goal === null) {
        unstick(this.ball, this.stall);
        continue;
      }
      this.score[goal]++;
      this.scorer = this.ball.by ?? null;
      this.cheer = CHEER;
      if (this.golden || this.score[goal] >= this.rounds) {
        this.finish();
        return true;
      }
    }
    // Stan do graczy 20 razy na sekundę.
    if (now - this.sent < 45) return false;
    this.sent = now;
    // Zmiana wyniku lub bonusu idzie pełnym stanem, zwykły ruch lekką klatką.
    return before === state() ? 'frame' : true;
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const k = this.kickers.find((x) => x.id === playerId && !x.bot);
    if (!k || action !== 'move') return false;
    const p = (payload ?? {}) as { x?: unknown; y?: unknown; kick?: unknown; sprint?: unknown };
    const axis = (v: unknown) => Math.max(-1, Math.min(1, Number(v) || 0));
    k.input = { x: axis(p.x), y: axis(p.y), kick: !!p.kick, sprint: !!p.sprint };
    // Bez rozsyłania: pozycje pójdą z najbliższym tickiem.
    return false;
  }

  getPublicView(): Pub {
    const b = this.ball;
    return {
      stage: this.phase as Pub['stage'],
      score: this.score,
      players: this.playing().map((k) => [k.id, k.team, r1(k.x), r1(k.y), r1(k.vx), r1(k.vy), Math.round(k.stamina * 100), (k.turbo ? 1 : 0) | (k.power ? 2 : 0) | (k.ice ? 4 : 0)]),
      ball: [r1(b.x), r1(b.y), r1(b.vx), r1(b.vy), r1(b.spin ?? 0)],
      cheer: this.cheer > 0,
      scorer: this.scorer,
      ready: this.ready > 0,
      golden: this.golden,
      boost: this.boost
    };
  }

  getPrivateView(): null {
    return null;
  }
}

function view(): GameView {
  let ctx: ViewContext;
  let pub: Pub;
  let at = 0;
  let frame = 0;
  let prev = 0;
  let spun = 0;
  /* Własny pionek liczony na miejscu, żeby reagował od razu, i łagodnie dociągany do stanu Hosta. */
  let me: Mover | null = null;
  let carry = 0;
  let trail: { t: number; x: number; y: number }[] = [];
  /* Pozostałe obiekty doganiają płynnie, zamiast przeskakiwać przy każdym pakiecie. */
  const shown = new Map<string, { x: number; y: number }>();
  const smooth = (key: string, x: number, y: number, vx: number, vy: number, dt: number) => {
    let s = shown.get(key);
    if (!s || Math.hypot(s.x - x, s.y - y) > 10) shown.set(key, (s = { x, y }));
    const k = 1 - Math.exp(-dt * 15);
    s.x += vx * dt;
    s.y += vy * dt;
    s.x += (x - s.x) * k;
    s.y += (y - s.y) * k;
    return s;
  };

  let trailBall: { x: number; y: number }[] = [];
  let goal: { at: number; side: 0 | 1 } | null = null;
  const canvas = h('canvas', { class: 'ko-pitch', width: 1120, height: 600, 'aria-label': 'Boisko' });
  const board = h('div', { class: 'ko-score', role: 'status' });
  const keys = new Set<string>();
  let stick = { x: 0, y: 0 };
  const held = { kick: false, sprint: false };
  let sentKey = '0,0,false,false';
  let sentAt = 0;
  let timer = 0;

  const input = () => {
    const key = (...names: string[]) => (names.some((n) => keys.has(n)) ? 1 : 0);
    return {
      x: stick.x || key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA'),
      y: stick.y || key('ArrowDown', 'KeyS') - key('ArrowUp', 'KeyW'),
      kick: held.kick || keys.has('Space'),
      sprint: held.sprint || keys.has('ShiftLeft') || keys.has('ShiftRight')
    };
  };
  const send = () => {
    const next = Object.values(input()).join();
    if (next === sentKey) return;
    // Najwyżej 20 wiadomości na sekundę (limit Hosta to 40).
    const wait = 50 - (performance.now() - sentAt);
    clearTimeout(timer);
    if (wait > 0) {
      timer = window.setTimeout(send, wait);
      return;
    }
    sentKey = next;
    sentAt = performance.now();
    ctx?.action('move', input());
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || !/^(Arrow|Key[WASD]$|Space$|Shift)/.test(e.code)) return;
    e.preventDefault();
    if (e.type === 'keydown') keys.add(e.code);
    else keys.delete(e.code);
    send();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  const knob = h('span', { class: 'ko-knob' });
  const pad = h('div', { class: 'ko-stick', 'aria-label': 'Joystick' }, knob);
  const drag = (e: PointerEvent) => {
    const box = pad.getBoundingClientRect();
    let x = (e.clientX - box.left) / box.width * 2 - 1;
    let y = (e.clientY - box.top) / box.height * 2 - 1;
    const len = Math.max(1, Math.hypot(x, y));
    x /= len;
    y /= len;
    knob.style.translate = `${x * 45}px ${y * 45}px`;
    // Martwa strefa w środku, dalej ćwierci: płynnie, a bez wysyłania każdego drgnięcia.
    const snap = (v: number) => Math.round(Math.max(-1, Math.min(1, v * 1.3)) * 4) / 4;
    stick = Math.hypot(x, y) < 0.2 ? { x: 0, y: 0 } : { x: snap(x), y: snap(y) };
    send();
  };
  const release = () => {
    knob.style.translate = '';
    stick = { x: 0, y: 0 };
    send();
  };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); drag(e); });
  pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) drag(e); });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);

  const button = (name: 'kick' | 'sprint', label: string) => {
    const b = h('button', { type: 'button', class: `ko-btn ko-${name}` }, label);
    const set = (on: boolean) => () => { held[name] = on; send(); };
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true)(); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, set(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  };

  // W poziomie boisko zasłania górny pasek, więc Host kończy grę stąd (ten sam przycisk i pytanie).
  const end = h('button', { type: 'button', class: 'small ko-end', hidden: true, onClick: () => document.querySelector<HTMLButtonElement>('.end-game')?.click() }, '✕ Zakończ');
  const full = document.documentElement.requestFullscreen
    ? h('button', { type: 'button', class: 'small ko-full', onClick: async () => {
      if (document.fullscreenElement) return void document.exitFullscreen();
      await document.documentElement.requestFullscreen().catch(() => undefined);
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => undefined);
    } }, '⛶ Pełny ekran')
    : null;

  const draw = (time: number) => {
    frame = requestAnimationFrame(draw);
    const g = canvas.getContext('2d');
    if (!g || !pub) return;
    const dt = Math.min(0.1, (time - prev) / 1000 || 0);
    prev = time;
    // Między pakietami przesuwamy obiekty po ich prędkości.
    const live = pub.stage === 'playing' && !pub.cheer && !pub.ready;
    const t = live ? Math.min(0.15, (performance.now() - at) / 1000) : 0;
    const move = live ? 1 : 0;
    const ball = smooth('', pub.ball[0] + pub.ball[2] * t, pub.ball[1] + pub.ball[3] * t, pub.ball[2] * move, pub.ball[3] * move, dt);
    const scene: Scene = {
      ball: { x: ball.x, y: ball.y, angle: (spun += Math.hypot(pub.ball[2], pub.ball[3]) * dt / BR) },
      boost: pub.boost,
      time: time / 1000,
      trail: (trailBall = live && Math.hypot(pub.ball[2], pub.ball[3]) > 28 ? [...trailBall, { x: ball.x, y: ball.y }].slice(-7) : trailBall.slice(1)),
      burst: goal && { age: (time - goal.at) / 1000, side: goal.side },
      players: pub.players.map(([id, team, x, y, vx, vy, stamina, flags], i) => {
        const mine = id === ctx.me;
        let px: number;
        let py: number;
        if (!mine) ({ x: px, y: py } = smooth(id, x + vx * t, y + vy * t, vx * move, vy * move, dt));
        else {
          if (!me || !live || Math.hypot(me.x - x, me.y - y) > 14) {
            me = { ...mover(id), x, y, vx, vy, stamina: stamina / 100 };
            trail = [];
          } else {
            me.turbo = flags & 1 ? 1 : 0;
            me.ice = flags & 4 ? 1 : 0;
            for (carry += dt; carry >= DT; carry -= DT) movePlayer(me, input());
            /* Stan Hosta jest spóźniony: jeśli leży na naszym niedawnym torze, to tylko opóźnienie.
               Korygujemy wyłącznie odchyłkę od toru (np. zderzenie), więc nic nie ciągnie wstecz. */
            trail = [...trail.filter((p) => time - p.t < 800), { t: time, x: me.x, y: me.y }];
            const near = trail.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
            const pull = 1 - Math.exp(-dt * 6);
            const ex = (x - near.x) * pull;
            const ey = (y - near.y) * pull;
            me.x += ex;
            me.y += ey;
            for (const p of trail) {
              p.x += ex;
              p.y += ey;
            }
          }
          px = me.x + me.vx * carry;
          py = me.y + me.vy * carry;
        }
        return {
          x: px, y: py, team, mine, flags,
          stamina: stamina / 100,
          number: pub.players.slice(0, i + 1).filter((p) => p[1] === team).length,
          name: id.startsWith('bot') ? 'Bot' : (playerOf(ctx.state, id)?.nick ?? '').slice(0, 9)
        };
      })
    };
    drawPitch(g, scene);
  };
  frame = requestAnimationFrame(draw);

  const el = h('div', { class: 'ko' }, board, canvas, end,
    h('div', { class: 'ko-left' }, pad),
    h('div', { class: 'ko-right' }, button('sprint', 'Sprint'), button('kick', 'Strzał')),
    h('div', { class: 'ko-help' }, full, h('span', { class: 'ko-rotate' }, 'Obróć telefon poziomo, żeby mieć duże boisko.'), h('span', { class: 'ko-keys' }, 'Strzałki lub WASD, spacja to strzał, Shift to sprint.')));
  return {
    el,
    update(next) {
      ctx = next;
      const before = pub as Pub | undefined;
      if (pub !== ctx.state.gamePublic) at = performance.now();
      pub = ctx.state.gamePublic as Pub;
      /* Dźwięki i efekty wynikają z różnicy między dwoma stanami, więc Host nie musi nic dosyłać. */
      if (before && before !== pub) {
        if (pub.cheer && !before.cheer) {
          const side = pub.score[0] > before.score[0] ? 1 : 0;
          goal = { at: performance.now(), side };
          play('whistle');
          play('good');
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches) canvas.animate?.([{ translate: '0 0' }, { translate: '-9px 4px' }, { translate: '8px -5px' }, { translate: '-5px 2px' }, { translate: '0 0' }], { duration: 420 });
        } else if (!pub.cheer && Math.hypot(pub.ball[2], pub.ball[3]) - Math.hypot(before.ball[2], before.ball[3]) > 14) play('kick');
        if (before.boost && !pub.boost && !pub.cheer && !pub.ready) play('coin');
        if ((before.stage === 'preload' && pub.stage === 'playing') || (before.ready && !pub.ready)) play('whistle');
      }
      end.hidden = !ctx.isHost;
      keyed(board, [pub.score, pub.cheer, pub.ready, pub.stage, pub.golden, pub.scorer], () => {
        const scorer = pub.scorer?.startsWith('bot') ? 'Bot' : playerOf(ctx.state, pub.scorer ?? '')?.nick;
        const note = pub.cheer ? `⚽ GOL!${scorer ? ` ${scorer}` : ''}` : pub.ready ? 'Gotowi…' : pub.golden ? 'Złoty gol: następna bramka wygrywa' : null;
        return [
          h('div', { class: 'ko-result', 'aria-label': `${TEAM_NAMES[0]} ${pub.score[0]}, ${TEAM_NAMES[1]} ${pub.score[1]}` },
            h('span', { class: 'ko-team a' }, '▲'), h('b', {}, `${pub.score[0]} : ${pub.score[1]}`), h('span', { class: 'ko-team b' }, '●')),
          note ? h('strong', {}, note) : null,
          pub.stage === 'preload' ? h('span', {}, 'Twój pionek ma żółtą obwódkę. ', chip(playerOf(ctx.state, ctx.me))) : null
        ];
      });
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    }
  };
}

/** Z botami wystarczy jedna osoba; bez nich w obu drużynach ktoś musi być. */
function canStart(ids: string[], s: RoomSettings): string | null {
  if (ids.length > 8) return 'Kopanka jest dla 2–8 graczy.';
  if (!s.kopankaBots && teamsOf(ids, s).teams.some((t) => !t.length)) return 'W każdej drużynie musi być ktoś (albo włącz boty).';
  return null;
}

export const kopanka: GameDef = {
  id: 'kopanka',
  name: 'Kopanka',
  blurb: 'Piłka z góry: sprint, podkręcane strzały i bonusy.',
  icon: '⚽',
  theme: 'g-ko',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: [
    'Wbij piłkę do bramki przeciwnika. Mecz trwa 3 minuty albo do ustalonej liczby goli; przy remisie gra się złotego gola.',
    'Sprint zużywa kondycję. Strzał w biegu w bok podkręca piłkę.',
    'Bonusy na boisku: błyskawica to turbo, płomień to mocny strzał, śnieżka zamraża przeciwników.',
    'Komputer: strzałki lub WASD, spacja to strzał, Shift to sprint. Telefon: joystick i przyciski, najlepiej poziomo.',
    'Mecz liczy przeglądarka Hosta: jej karta musi być widoczna, a opóźnienie zależy od łącza.'
  ],
  minPlayers: 1,
  defaultRounds: 3,
  defaultCategories: [],
  load: async () => null,
  canStart,
  create: () => new Kopanka(),
  view
};
