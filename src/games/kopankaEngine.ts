/** Fizyka boiska 100 × 60. Czysta logika, liczona tylko u Hosta. */
export const W = 100;
export const H = 60;
export const GOAL = 22;
export const PR = 2.4;
export const BR = 1.5;
const ACCEL = 140;
const MAX_V = 28;
const KICK = 48;
export const DT = 1 / 60;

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
}

/** Bramka strzelona przez drużynę 0 (w prawo) lub 1 (w lewo), inaczej null. */
export function step(players: (Body & { input: Input })[], ball: Body): 0 | 1 | null {
  for (const p of players) {
    const len = Math.hypot(p.input.x, p.input.y) || 1;
    p.vx += (p.input.x / len) * ACCEL * DT;
    p.vy += (p.input.y / len) * ACCEL * DT;
    p.vx *= 0.94;
    p.vy *= 0.94;
    const v = Math.hypot(p.vx, p.vy);
    if (v > MAX_V) {
      p.vx *= MAX_V / v;
      p.vy *= MAX_V / v;
    }
    p.x = Math.min(W - PR, Math.max(PR, p.x + p.vx * DT));
    p.y = Math.min(H - PR, Math.max(PR, p.y + p.vy * DT));
  }
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) push(players[i], players[j], PR * 2, 0.5);
  for (const p of players) {
    const d = push(p, ball, PR + BR, 0.05);
    if (p.input.kick && d < PR + BR + 1) {
      const dx = ball.x - p.x;
      const dy = ball.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      ball.vx = (dx / len) * KICK;
      ball.vy = (dy / len) * KICK;
    }
  }
  ball.vx *= 0.988;
  ball.vy *= 0.988;
  ball.x += ball.vx * DT;
  ball.y += ball.vy * DT;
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

/** Rozsuwa dwa koła; `share` to część ruchu przypadająca pierwszemu. Zwraca odległość przed rozsunięciem. */
function push(a: Body, b: Body, min: number, share: number): number {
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
    b.vx -= nx * rel * (1 - share) * 1.4;
    b.vy -= ny * rel * (1 - share) * 1.4;
  }
  return d;
}
