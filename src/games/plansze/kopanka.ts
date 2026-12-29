import { chip, h, keyed } from '../../ui/dom';
import { BasePlugin, playerOf, type GameDef, type GameView, type ViewContext } from '../common';
import { BR, DT, GOAL, H, PR, W, step, type Body, type Input } from './kopankaEngine';
import { TEAM_NAMES, teamsOf } from '../teams';

const MATCH = 180_000;
const FREEZE = 1.5;
const TEAM_COLORS = ['#ea580c', '#2563eb'];

type Kicker = Body & { id: string; team: 0 | 1; input: Input };

interface Pub {
  stage: 'preload' | 'playing' | 'scoreboard';
  score: [number, number];
  /** [id, drużyna, x, y, vx, vy] */
  players: [string, 0 | 1, number, number, number, number][];
  ball: [number, number, number, number];
  frozen: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export class Kopanka extends BasePlugin<Pub, null> {
  id = 'kopanka' as const;
  private kickers: Kicker[] = [];
  private ball: Body = { x: 0, y: 0, vx: 0, vy: 0 };
  private score: [number, number] = [0, 0];
  private freeze = 0;
  private last = 0;
  private sent = 0;
  private now: () => number;

  constructor(now: () => number = () => performance.now()) {
    super();
    this.now = now;
  }

  protected setup(): void {
    const { teams } = teamsOf(this.ids, this.settings);
    this.kickers = teams.flatMap((ids, team) => ids.map((id) => ({ id, team: team as 0 | 1, x: 0, y: 0, vx: 0, vy: 0, input: { x: 0, y: 0, kick: false } })));
    this.roundNo = 1;
    this.kickoff();
    this.setPhase('preload', 2500);
  }

  private kickoff(): void {
    Object.assign(this.ball, { x: W / 2, y: H / 2, vx: 0, vy: 0 });
    for (const team of [0, 1] as const) {
      const mates = this.kickers.filter((k) => k.team === team);
      mates.forEach((k, i) => Object.assign(k, { x: team ? W * 0.75 : W * 0.25, y: (H * (i + 1)) / (mates.length + 1), vx: 0, vy: 0 }));
    }
  }

  onTimerEnd(): void {
    if (this.phase === 'preload') {
      this.last = this.now();
      this.setPhase('playing', MATCH);
    } else this.finish();
  }

  private finish(): void {
    const [a, b] = this.score;
    if (a !== b) for (const k of this.kickers) if (k.team === (a > b ? 0 : 1)) this.award(k.id, { wins: 1 });
    this.setPhase('scoreboard');
  }

  override tick(): boolean | 'frame' {
    if (this.phase !== 'playing') return false;
    const now = this.now();
    // Przy uśpionej karcie Hosta czas fizyki zwalnia, zamiast przeskakiwać.
    let left = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    const before = `${this.score}:${this.freeze > 0}`;
    for (; left >= DT / 2; left -= DT) {
      if (this.freeze > 0) {
        this.freeze -= DT;
        if (this.freeze <= 0) this.kickoff();
        continue;
      }
      const goal = step(this.kickers.filter((k) => !this.away.has(k.id)), this.ball);
      if (goal === null) continue;
      this.score[goal]++;
      this.freeze = FREEZE;
      if (this.score[goal] >= this.rounds) {
        this.finish();
        return true;
      }
    }
    // Stan do graczy najwyżej 10 razy na sekundę.
    if (now - this.sent < 95) return false;
    this.sent = now;
    // Gol i wznowienie idą pełnym stanem, zwykły ruch lekką klatką.
    return before === `${this.score}:${this.freeze > 0}` ? 'frame' : true;
  }

  onPlayerAction(playerId: string, action: string, payload: unknown): boolean {
    const k = this.kickers.find((x) => x.id === playerId);
    if (!k || action !== 'move') return false;
    const p = (payload ?? {}) as { x?: unknown; y?: unknown; kick?: unknown };
    const axis = (v: unknown) => Math.max(-1, Math.min(1, Number(v) || 0));
    k.input = { x: axis(p.x), y: axis(p.y), kick: !!p.kick };
    // Bez rozsyłania: pozycje pójdą z najbliższym tickiem.
    return false;
  }

  getPublicView(): Pub {
    const b = this.ball;
    return {
      stage: this.phase as Pub['stage'],
      score: this.score,
      players: this.kickers.filter((k) => !this.away.has(k.id)).map((k) => [k.id, k.team, r1(k.x), r1(k.y), r1(k.vx), r1(k.vy)]),
      ball: [r1(b.x), r1(b.y), r1(b.vx), r1(b.vy)],
      frozen: this.freeze > 0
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
  const canvas = h('canvas', { class: 'pitch', width: 1000, height: 600, 'aria-label': 'Boisko' });
  const board = h('div', { class: 'center' });
  const keys = new Set<string>();
  let stick = { x: 0, y: 0 };
  let kicking = false;
  let sentKey = '0,0,false';
  let sentAt = 0;
  let timer = 0;

  const send = () => {
    const held = (...names: string[]) => (names.some((n) => keys.has(n)) ? 1 : 0);
    const x = stick.x || held('ArrowRight', 'KeyD') - held('ArrowLeft', 'KeyA');
    const y = stick.y || held('ArrowDown', 'KeyS') - held('ArrowUp', 'KeyW');
    const kick = kicking || keys.has('Space');
    const next = `${x},${y},${kick}`;
    if (next === sentKey) return;
    // Najwyżej 10 wiadomości na sekundę (limit Hosta to 12).
    const wait = 100 - (performance.now() - sentAt);
    clearTimeout(timer);
    if (wait > 0) {
      timer = window.setTimeout(send, wait);
      return;
    }
    sentKey = next;
    sentAt = performance.now();
    ctx?.action('move', { x, y, kick });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || !/^(Arrow|Key[WASD]$|Space$)/.test(e.code)) return;
    e.preventDefault();
    if (e.type === 'keydown') keys.add(e.code);
    else keys.delete(e.code);
    send();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  const knob = h('span', { class: 'knob' });
  const pad = h('div', { class: 'stick', 'aria-label': 'Joystick' }, knob);
  const drag = (e: PointerEvent) => {
    const box = pad.getBoundingClientRect();
    let x = (e.clientX - box.left) / box.width * 2 - 1;
    let y = (e.clientY - box.top) / box.height * 2 - 1;
    const len = Math.max(1, Math.hypot(x, y));
    x /= len;
    y /= len;
    knob.style.transform = `translate(${x * 40}px, ${y * 40}px)`;
    // Trzy stany na oś, żeby nie wysyłać każdego drgnięcia palca.
    stick = { x: Math.abs(x) > 0.35 ? Math.sign(x) : 0, y: Math.abs(y) > 0.35 ? Math.sign(y) : 0 };
    send();
  };
  const release = () => {
    knob.style.transform = '';
    stick = { x: 0, y: 0 };
    send();
  };
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); drag(e); });
  pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) drag(e); });
  pad.addEventListener('pointerup', release);
  pad.addEventListener('pointercancel', release);
  const kick = h('button', { type: 'button', class: 'primary kick' }, 'Strzał');
  const setKick = (on: boolean) => () => { kicking = on; send(); };
  kick.addEventListener('pointerdown', setKick(true));
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) kick.addEventListener(type, setKick(false));

  const draw = () => {
    frame = requestAnimationFrame(draw);
    const g = canvas.getContext('2d');
    if (!g || !pub) return;
    // Między pakietami przesuwamy obiekty po ich prędkości.
    const t = pub.frozen || pub.stage !== 'playing' ? 0 : Math.min(0.15, (performance.now() - at) / 1000);
    const k = 10;
    g.fillStyle = '#15803d';
    g.fillRect(0, 0, W * k, H * k);
    g.strokeStyle = '#ffffffaa';
    g.lineWidth = 4;
    g.strokeRect(2, 2, W * k - 4, H * k - 4);
    g.beginPath();
    g.moveTo((W / 2) * k, 0);
    g.lineTo((W / 2) * k, H * k);
    g.moveTo((W / 2 + 9) * k, (H / 2) * k);
    g.arc((W / 2) * k, (H / 2) * k, 90, 0, Math.PI * 2);
    g.stroke();
    for (const team of [0, 1]) {
      g.fillStyle = TEAM_COLORS[team];
      g.fillRect(team ? W * k - 10 : 0, (H / 2 - GOAL / 2) * k, 10, GOAL * k);
    }
    const circle = (x: number, y: number, radius: number, color: string) => {
      g.beginPath();
      g.arc(x * k, y * k, radius * k, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
      g.stroke();
    };
    g.strokeStyle = '#fff';
    g.font = 'bold 20px sans-serif';
    g.textAlign = 'center';
    for (const [id, team, x, y, vx, vy] of pub.players) {
      const px = x + vx * t;
      const py = y + vy * t;
      circle(px, py, PR, TEAM_COLORS[team]);
      g.fillStyle = '#fff';
      g.fillText((playerOf(ctx.state, id)?.nick ?? '').slice(0, 8), px * k, (py + PR) * k + 20);
      if (id === ctx.me) {
        g.beginPath();
        g.arc(px * k, py * k, (PR + 0.8) * k, 0, Math.PI * 2);
        g.strokeStyle = '#fde047';
        g.stroke();
        g.strokeStyle = '#fff';
      }
    }
    circle(pub.ball[0] + pub.ball[2] * t, pub.ball[1] + pub.ball[3] * t, BR, '#f8fafc');
  };
  draw();

  const el = h('div', { class: 'stack' }, board, canvas, h('div', { class: 'controls' }, pad, kick),
    h('p', { class: 'center muted' }, 'Klawiatura: strzałki lub WASD, spacja = strzał.'));
  return {
    el,
    update(next) {
      ctx = next;
      pub = ctx.state.gamePublic as Pub;
      at = performance.now();
      keyed(board, [pub.score, pub.frozen, pub.stage], () => [
        h('p', { class: 'big' }, `${TEAM_NAMES[0]} ${pub.score[0]} : ${pub.score[1]} ${TEAM_NAMES[1]}`),
        pub.frozen ? h('strong', {}, '⚽ GOL!') : null,
        pub.stage === 'preload' ? h('p', {}, 'Ustawcie się! Twój pionek ma żółtą obwódkę. ', chip(playerOf(ctx.state, ctx.me))) : null
      ]);
    },
    destroy() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    }
  };
}

export const kopanka: GameDef = {
  id: 'kopanka',
  name: 'Kopanka',
  blurb: 'Piłka z góry: dwie drużyny i jedna kulka.',
  icon: '⚽',
  theme: 'g-ko',
  score: { value: (s) => s.wins ?? 0, format: (s) => `${s.wins ?? 0} wygr.` },
  rules: ['Wbij piłkę do bramki przeciwnika. Mecz trwa 3 minuty albo do ustalonej liczby goli.', 'Komputer: strzałki lub WASD, spacja to strzał. Telefon: joystick i przycisk.', 'Mecz liczy przeglądarka Hosta: jej karta musi być widoczna, a opóźnienie zależy od łącza.'],
  minPlayers: 2,
  defaultRounds: 3,
  defaultCategories: [],
  load: async () => null,
  canStart: (ids, s) =>
    ids.length > 8 ? 'Kopanka jest dla 2–8 graczy.' : teamsOf(ids, s).teams.some((t) => !t.length) ? 'W każdej drużynie musi być ktoś.' : null,
  create: () => new Kopanka(),
  view
};
