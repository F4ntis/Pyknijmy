/** Fizyka boiska 100 × 60. Czysta logika: Host liczy mecz, a gracz tą samą funkcją przewiduje swój ruch. */
export const W = 100;
export const H = 60;
export const GOAL = 22;
export const PR = 2.4;
export const BR = 1.5;
export const DT = 1 / 60;
const ACCEL = 140;
const MAX_V = 24;
const SPRINT_V = 34;
const TURBO = 1.35;
const KICK = 48;
const SPIN = 1.8;
const POST = 0.9;
export const POSTS = [0, W].flatMap((x) => [(H - GOAL) / 2, (H + GOAL) / 2].map((y) => ({ x, y })));

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
export interface Input {
  x: number;
  y: number;
  kick: boolean;
  sprint: boolean;
}
export interface Mover extends Body {
  id: string;
  input: Input;
  /** 0–1; sprint ją zużywa. */
  stamina: number;
  /** Sekundy do końca bonusów i blokad. */
  turbo: number;
  power: number;
  ice: number;
  cooldown: number;
}
export interface Ball extends Body {
  spin?: number;
  /** Kto ostatni dotknął piłki. */
  by?: string;
  /** Na zmianę odwraca kolejność zawodników w kroku. */
  flip?: boolean;
}

export const mover = (id: string): Mover => ({
  id, x: 0, y: 0, vx: 0, vy: 0, input: { x: 0, y: 0, kick: false, sprint: false }, stamina: 1, turbo: 0, power: 0, ice: 0, cooldown: 0
});

/** Jeden krok ruchu zawodnika. Wychylenie joysticka jest analogowe (długość ≤ 1). */
export function movePlayer(p: Mover, input: Input): void {
  for (const k of ['turbo', 'power', 'ice', 'cooldown'] as const) p[k] = Math.max(0, p[k] - DT);
  const len = Math.max(1, Math.hypot(input.x, input.y));
  const moving = !p.ice && (input.x !== 0 || input.y !== 0);
  const sprint = moving && input.sprint && p.stamina > 0.02;
  p.stamina = Math.min(1, Math.max(0, p.stamina + (sprint ? -0.45 : 0.22) * DT));
  if (moving) {
    p.vx += (input.x / len) * ACCEL * (sprint ? 1.4 : 1) * DT;
    p.vy += (input.y / len) * ACCEL * (sprint ? 1.4 : 1) * DT;
  }
  const drag = p.ice ? 0.8 : 0.93;
  p.vx *= drag;
  p.vy *= drag;
  const max = (sprint ? SPRINT_V : MAX_V) * (p.turbo ? TURBO : 1);
  const v = Math.hypot(p.vx, p.vy);
  if (v > max) {
    p.vx *= max / v;
    p.vy *= max / v;
  }
  p.x = Math.min(W - PR, Math.max(PR, p.x + p.vx * DT));
  p.y = Math.min(H - PR, Math.max(PR, p.y + p.vy * DT));
}

/** Bramka strzelona przez drużynę 0 (w prawo) lub 1 (w lewo), inaczej null. */
export function step(players: Mover[], ball: Ball): 0 | 1 | null {
  for (const p of players) movePlayer(p, p.input);
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) push(players[i], players[j], PR * 2, 0.5, 1);
  // Strzały z tego samego kroku się sumują: kolejność na liście nie daje nikomu przewagi.
  const kicks: { vx: number; vy: number; spin: number; by: string }[] = [];
  ball.flip = !ball.flip;
  for (const p of ball.flip ? players : [...players].reverse()) {
    const d = push(p, ball, PR + BR, 0.05);
    if (d < PR + BR) ball.by = p.id;
    if (p.input.kick && !p.cooldown && !p.ice && d < PR + BR + 1.2) {
      const dx = ball.x - p.x;
      const dy = ball.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const force = KICK * (p.power ? 1.5 : 1);
      // Bieg w bok względem strzału podkręca piłkę w tę stronę.
      const spin = Math.max(-SPIN, Math.min(SPIN, ((dx * p.vy - dy * p.vx) / len / MAX_V) * SPIN));
      kicks.push({ vx: (dx / len) * force, vy: (dy / len) * force, spin, by: p.id });
      p.cooldown = 0.35;
    }
  }
  if (kicks.length) {
    const mean = (k: 'vx' | 'vy' | 'spin') => kicks.reduce((sum, x) => sum + x[k], 0) / kicks.length;
    Object.assign(ball, { vx: mean('vx'), vy: mean('vy'), spin: mean('spin'), by: kicks.at(-1)!.by });
  }
  const turn = (ball.spin ?? 0) * DT;
  [ball.vx, ball.vy] = [ball.vx - ball.vy * turn, ball.vy + ball.vx * turn];
  ball.spin = (ball.spin ?? 0) * 0.975;
  ball.vx *= 0.988;
  ball.vy *= 0.988;
  // Narożniki są lekko „pochyłe”, żeby piłka w nich nie utknęła.
  if (Math.min(ball.x, W - ball.x) < 7 && Math.min(ball.y, H - ball.y) < 7) {
    ball.vx += Math.sign(W / 2 - ball.x) * 30 * DT;
    ball.vy += Math.sign(H / 2 - ball.y) * 30 * DT;
  }
  ball.x += ball.vx * DT;
  ball.y += ball.vy * DT;
  for (const post of POSTS) bounce(ball, post);
  const inGoal = Math.abs(ball.y - H / 2) < GOAL / 2;
  if (inGoal && ball.x > W + BR) return 0;
  if (inGoal && ball.x < -BR) return 1;
  if (!inGoal) {
    if (ball.x < BR) [ball.x, ball.vx] = [BR, Math.abs(ball.vx) * 0.8];
    if (ball.x > W - BR) [ball.x, ball.vx] = [W - BR, -Math.abs(ball.vx) * 0.8];
  }
  if (ball.y < BR) [ball.y, ball.vy] = [BR, Math.abs(ball.vy) * 0.8];
  if (ball.y > H - BR) [ball.y, ball.vy] = [H - BR, -Math.abs(ball.vy) * 0.8];
  return null;
}

function bounce(ball: Ball, post: { x: number; y: number }): void {
  const dx = ball.x - post.x;
  const dy = ball.y - post.y;
  const d = Math.hypot(dx, dy);
  if (!d || d >= BR + POST) return;
  const nx = dx / d;
  const ny = dy / d;
  const into = ball.vx * nx + ball.vy * ny;
  if (into < 0) {
    ball.vx -= 1.8 * into * nx;
    ball.vy -= 1.8 * into * ny;
  }
  ball.x = post.x + nx * (BR + POST);
  ball.y = post.y + ny * (BR + POST);
}

/** Rozsuwa dwa koła; `share` to część ruchu przypadająca pierwszemu. Zwraca odległość przed rozsunięciem. */
function push(a: Body, b: Body, min: number, share: number, bounce = 1.4): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 0.001;
  if (d >= min) return d;
  const nx = dx / d;
  const ny = dy / d;
  const over = min - d;
  a.x -= nx * over * share;
  a.y -= ny * over * share;
  b.x += nx * over * (1 - share);
  b.y += ny * over * (1 - share);
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    a.vx += nx * rel * share;
    a.vy += ny * rel * share;
    b.vx -= nx * rel * (1 - share) * bounce;
    b.vy -= ny * rel * (1 - share) * bounce;
  }
  return d;
}

/** Rzut sędziowski: piłka, która od kilku sekund stoi w miejscu, wraca w stronę środka. */
export interface Stall {
  x: number;
  y: number;
  t: number;
}
export function unstick(ball: Ball, stall: Stall): void {
  if (Math.hypot(ball.x - stall.x, ball.y - stall.y) > 5) Object.assign(stall, { x: ball.x, y: ball.y, t: 0 });
  else if ((stall.t += DT) > 4) {
    const to = unit(W / 2 - ball.x, H / 2 - ball.y);
    Object.assign(ball, { x: ball.x + to.x * 6, y: ball.y + to.y * 6, vx: to.x * 30, vy: to.y * 30 });
    stall.t = 0;
  }
}

/** Ruch bota: jeden na drużynę goni piłkę, reszta pilnuje tyłów. */
export function botInput(bot: Mover, team: 0 | 1, chaser: boolean, lane: number, ball: Ball): Input {
  const dir = team ? -1 : 1;
  // Celuje w dalszy słupek, nie w sam środek.
  const goal = { x: team ? 0 : W, y: H / 2 + (ball.y > H / 2 ? -7 : 7) };
  const own = { x: team ? W : 0, y: H / 2 };
  const toGoal = unit(goal.x - ball.x, goal.y - ball.y);
  const toOwn = unit(own.x - ball.x, own.y - ball.y);
  const toBall = unit(ball.x - bot.x, ball.y - bot.y);
  const dist = Math.hypot(ball.x - bot.x, ball.y - bot.y);
  let tx: number;
  let ty: number;
  if (chaser) {
    tx = ball.x - toGoal.x * (PR + BR - 0.4);
    ty = ball.y - toGoal.y * (PR + BR - 0.4);
    // Przed piłką (od strony bramki przeciwnika): obejdź ją bokiem, żeby nie wbić samobója.
    if ((bot.x - ball.x) * dir > -1) {
      tx = ball.x - dir * 7;
      ty = ball.y + (bot.y >= ball.y ? 7 : -7);
    }
  } else if (lane === 2) {
    // Trzeci bot czeka z przodu na dobitkę.
    tx = Math.max(8, Math.min(W - 8, ball.x + dir * 18));
    ty = H - ball.y;
  } else {
    tx = own.x + (ball.x - own.x) * (0.3 + lane * 0.2);
    ty = H / 2 + (ball.y - H / 2) * 0.7 + (lane % 2 ? 9 : -9) * Math.min(1, lane);
  }
  // Przy bandzie nie da się stanąć za piłką: bot wbija się w nią i wybija byle nie do siebie.
  const wall = chaser && (Math.min(ball.y, H - ball.y) < 6 || Math.min(ball.x, W - ball.x) < 6);
  if (wall) [tx, ty] = [ball.x, ball.y];
  const far = Math.hypot(tx - bot.x, ty - bot.y);
  const move = unit(tx - bot.x, ty - bot.y);
  const speed = 0.85 * Math.min(1, far / 3);
  return {
    x: move.x * speed,
    y: move.y * speed,
    // Przy bandzie wystarczy, że strzał nie leci na własną bramkę.
    kick: dist < PR + BR + 1 && (wall ? toBall.x * toOwn.x + toBall.y * toOwn.y < 0.8 : toBall.x * toGoal.x + toBall.y * toGoal.y > 0.55),
    sprint: chaser && far > 14 && bot.stamina > 0.5
  };
}

function unit(x: number, y: number): { x: number; y: number } {
  const d = Math.hypot(x, y) || 1;
  return { x: x / d, y: y / d };
}
